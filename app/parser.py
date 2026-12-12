"""Creative naming convention parser and auto-tagger."""

from __future__ import annotations

import re
from typing import Any

from app.config import DEFAULT_AD_NAME_REGEX, get_settings
from app.db import Database

TAG_FIELDS = ("angle", "hook_type", "format", "creator", "landing_page")


def _clean_token(value: str | None) -> str:
    if not value:
        return "Untagged"
    cleaned = value.strip()
    # Strip trailing version marker like V1, v2, V12 if it bled into a field
    cleaned = re.sub(r"[\s_-]+v\d+$", "", cleaned, flags=re.IGNORECASE).strip()
    return cleaned or "Untagged"


def parse_ad_name(ad_name: str, pattern: str | None = None) -> dict[str, str]:
    """Parse an ad name into creative taxonomy tags using a configurable regex.

    Supports named capture groups: angle, hook_type, format, creator, landing_page.
    Falls back to positional delimiter splitting (`|` or `_`) if named groups are absent.
    """
    regex_str = (pattern or get_settings().ad_name_regex or DEFAULT_AD_NAME_REGEX).strip()
    result = {field: "Untagged" for field in TAG_FIELDS}
    if not ad_name or not ad_name.strip():
        return result

    name = ad_name.strip()
    try:
        compiled = re.compile(regex_str)
    except re.error as exc:
        raise ValueError(f"Invalid regex pattern: {exc}") from exc

    match = compiled.search(name)
    if match:
        groupdict = match.groupdict()
        if groupdict:
            for field in TAG_FIELDS:
                if field in groupdict and groupdict[field]:
                    result[field] = _clean_token(groupdict[field])
            return result
        # Positional fallback if regex had unnamed groups
        groups = match.groups()
        for idx, field in enumerate(TAG_FIELDS):
            if idx < len(groups) and groups[idx]:
                result[field] = _clean_token(groups[idx])
        return result

    # Fallback delimiter heuristic if regex didn't match at all
    sep = "|" if "|" in name else "_"
    parts = [p.strip() for p in name.split(sep) if p.strip()]
    # Ignore trailing version segment like V1/V3
    if parts and re.fullmatch(r"v\d+", parts[-1], flags=re.IGNORECASE):
        parts = parts[:-1]
    for idx, field in enumerate(TAG_FIELDS):
        if idx < len(parts):
            result[field] = _clean_token(parts[idx])
    return result


def preview_parse(ad_names: list[str], pattern: str | None = None) -> list[dict[str, Any]]:
    """Return parsed tag previews for a list of ad names."""
    previews: list[dict[str, Any]] = []
    for name in ad_names:
        tags = parse_ad_name(name, pattern=pattern)
        matched_count = sum(1 for v in tags.values() if v != "Untagged")
        previews.append({"ad_name": name, "tags": tags, "matched_fields": matched_count})
    return previews


def auto_tag_creatives(
    db: Database,
    pattern: str | None = None,
    overwrite_manual: bool = False,
) -> dict[str, int]:
    """Auto-tag creatives from raw Meta & TikTok ad names into creative_tags.

    Respects `is_manual_override = TRUE` unless `overwrite_manual=True`.
    """
    db.init_schema()
    ads = db.query(
        """
        SELECT 'meta:' || ad_id AS creative_key, 'meta' AS platform, ad_id, ad_name, destination_url
        FROM raw.meta_ads
        UNION ALL
        SELECT 'tiktok:' || ad_id AS creative_key, 'tiktok' AS platform, ad_id, ad_name, destination_url
        FROM raw.tiktok_ads
        """
    )

    existing_rows = db.query("SELECT creative_key, is_manual_override FROM creative_tags")
    existing_map = {r["creative_key"]: bool(r["is_manual_override"]) for r in existing_rows}

    tagged = 0
    skipped_manual = 0
    for ad in ads:
        ckey = ad["creative_key"]
        if not overwrite_manual and existing_map.get(ckey, False):
            skipped_manual += 1
            continue

        parsed = parse_ad_name(ad["ad_name"], pattern=pattern)
        lp = parsed["landing_page"]
        if lp == "Untagged" and ad.get("destination_url"):
            lp = ad["destination_url"]

        db.execute(
            """
            INSERT INTO creative_tags (
                creative_key, platform, ad_id, angle, hook_type, format,
                creator, landing_page, is_manual_override, updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, FALSE, now())
            ON CONFLICT (creative_key) DO UPDATE SET
                angle = excluded.angle,
                hook_type = excluded.hook_type,
                format = excluded.format,
                creator = excluded.creator,
                landing_page = excluded.landing_page,
                is_manual_override = FALSE,
                updated_at = excluded.updated_at
            """,
            [
                ckey,
                ad["platform"],
                ad["ad_id"],
                parsed["angle"],
                parsed["hook_type"],
                parsed["format"],
                parsed["creator"],
                lp,
            ],
        )
        tagged += 1

    return {"total_ads": len(ads), "tagged": tagged, "skipped_manual": skipped_manual}
