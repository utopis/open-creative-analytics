"""Meta Marketing API ingestion pipeline (dlt-backed, incremental 28-day lookback).

Pulls ad metadata (`raw.meta_ads`) and ad-level daily insights (`raw.meta_insights`)
including spend, impressions, clicks, purchases, purchase_value, video_play_actions,
3-second video views, ThruPlays, and video p25/p50/p75/p100 watched actions.

Configured strictly via environment variables:
  - META_ACCESS_TOKEN (System User token with `ads_read` scope)
  - META_AD_ACCOUNT_ID (e.g., act_1234567890)
  - META_API_VERSION (pinned, default v21.0)
  - META_LOOKBACK_DAYS (default 28 for attribution updates)

Never executes any network call unless credentials are explicitly configured.
"""

from __future__ import annotations

from datetime import UTC, date, datetime, timedelta
from typing import Any, Iterator

import dlt
import httpx

from app.config import get_settings
from app.db import Database, get_db

META_INSIGHT_FIELDS = ",".join(
    [
        "ad_id",
        "ad_name",
        "adset_id",
        "adset_name",
        "campaign_id",
        "campaign_name",
        "date_start",
        "spend",
        "impressions",
        "clicks",
        "actions",
        "action_values",
        "video_play_actions",
        "video_thruplay_watched_actions",
        "video_p25_watched_actions",
        "video_p50_watched_actions",
        "video_p75_watched_actions",
        "video_p100_watched_actions",
    ]
)

META_AD_FIELDS = ",".join(
    [
        "id",
        "name",
        "status",
        "effective_status",
        "adset_id",
        "campaign_id",
        "created_time",
        "adset{name}",
        "campaign{name}",
        "creative{id,thumbnail_url,video_id,object_story_spec}",
    ]
)


class ConnectorNotConfiguredError(RuntimeError):
    """Raised when attempting to run a live connector without required env vars."""


def _extract_action_value(actions: list[dict[str, Any]] | None, action_types: tuple[str, ...]) -> float:
    """Extract numeric value for the first matching Meta action_type."""
    if not actions:
        return 0.0
    for target in action_types:
        for item in actions:
            if item.get("action_type") == target:
                try:
                    return float(item.get("value", 0))
                except (TypeError, ValueError):
                    return 0.0
    return 0.0


def _extract_video_metric(items: list[dict[str, Any]] | None) -> int:
    """Extract integer count from Meta video_*_watched_actions arrays."""
    if not items:
        return 0
    total = 0
    for item in items:
        try:
            total += int(float(item.get("value", 0)))
        except (TypeError, ValueError):
            continue
    return total


def normalize_meta_insight_row(row: dict[str, Any]) -> dict[str, Any]:
    """Normalize a raw Meta Graph API insight JSON object into raw.meta_insights schema."""
    actions = row.get("actions") or []
    action_values = row.get("action_values") or []

    purchases = int(
        round(
            _extract_action_value(
                actions,
                ("omni_purchase", "purchase", "offsite_conversion.fb_pixel_purchase"),
            )
        )
    )
    purchase_value = round(
        _extract_action_value(
            action_values,
            ("omni_purchase", "purchase", "offsite_conversion.fb_pixel_purchase"),
        ),
        2,
    )
    # Meta 3-second video views are reported under actions[action_type='video_view']
    video_3s = int(round(_extract_action_value(actions, ("video_view",))))

    return {
        "ad_id": str(row["ad_id"]),
        "date": str(row["date_start"]),
        "spend": float(row.get("spend") or 0.0),
        "impressions": int(row.get("impressions") or 0),
        "clicks": int(row.get("clicks") or 0),
        "purchases": purchases,
        "purchase_value": purchase_value,
        "video_play_actions": _extract_video_metric(row.get("video_play_actions")),
        "video_3s_views": video_3s,
        "video_thruplays": _extract_video_metric(row.get("video_thruplay_watched_actions")),
        "video_p25_watched": _extract_video_metric(row.get("video_p25_watched_actions")),
        "video_p50_watched": _extract_video_metric(row.get("video_p50_watched_actions")),
        "video_p75_watched": _extract_video_metric(row.get("video_p75_watched_actions")),
        "video_p100_watched": _extract_video_metric(row.get("video_p100_watched_actions")),
    }


def normalize_meta_ad_row(ad: dict[str, Any]) -> dict[str, Any]:
    """Normalize a raw Meta Graph API ad object into raw.meta_ads schema."""
    creative = ad.get("creative") or {}
    has_video = bool(creative.get("video_id"))
    story_spec = creative.get("object_story_spec") or {}
    link_data = story_spec.get("link_data") or {}
    video_data = story_spec.get("video_data") or {}
    destination_url = (
        link_data.get("link")
        or (video_data.get("call_to_action") or {}).get("value", {}).get("link")
        or ""
    )
    media_type = "video" if (has_video or video_data) else ("carousel" if link_data.get("child_attachments") else "image")

    return {
        "ad_id": str(ad["id"]),
        "ad_name": str(ad.get("name") or ad["id"]),
        "adset_id": str(ad.get("adset_id") or ""),
        "adset_name": str((ad.get("adset") or {}).get("name") or ""),
        "campaign_id": str(ad.get("campaign_id") or ""),
        "campaign_name": str((ad.get("campaign") or {}).get("name") or ""),
        "creative_id": str(creative.get("id") or ad["id"]),
        "status": str(ad.get("effective_status") or ad.get("status") or "ACTIVE"),
        "thumbnail_url": str(creative.get("thumbnail_url") or ""),
        "preview_style": "",
        "video_duration_sec": 0.0,
        "media_type": media_type,
        "destination_url": str(destination_url),
        "created_time": ad.get("created_time") or datetime.now(UTC).isoformat(),
        "updated_at": datetime.now(UTC).isoformat(),
    }


def _paginate_graph_api(url: str, params: dict[str, Any], timeout: float = 30.0) -> Iterator[dict[str, Any]]:
    """Follow Meta Graph API cursor pagination until exhausted."""
    next_url: str | None = url
    next_params: dict[str, Any] | None = params
    with httpx.Client(timeout=timeout) as client:
        while next_url:
            resp = client.get(next_url, params=next_params)
            resp.raise_for_status()
            payload = resp.json()
            for item in payload.get("data") or []:
                yield item
            next_url = (payload.get("paging") or {}).get("next")
            next_params = None  # cursor URL already embeds query params


def build_meta_dlt_resources(
    access_token: str,
    ad_account_id: str,
    api_version: str = "v21.0",
    lookback_days: int = 28,
) -> tuple[Any, Any]:
    """Construct dlt resources for Meta ads and daily ad-level insights."""
    account = ad_account_id if ad_account_id.startswith("act_") else f"act_{ad_account_id}"
    base_url = f"https://graph.facebook.com/{api_version}/{account}"

    since_date = (date.today() - timedelta(days=lookback_days)).isoformat()
    until_date = date.today().isoformat()

    @dlt.resource(name="meta_ads", write_disposition="merge", primary_key="ad_id")
    def meta_ads() -> Iterator[dict[str, Any]]:
        params = {
            "access_token": access_token,
            "fields": META_AD_FIELDS,
            "limit": 200,
        }
        for ad in _paginate_graph_api(f"{base_url}/ads", params):
            yield normalize_meta_ad_row(ad)

    @dlt.resource(name="meta_insights", write_disposition="merge", primary_key=["ad_id", "date"])
    def meta_insights() -> Iterator[dict[str, Any]]:
        params = {
            "access_token": access_token,
            "level": "ad",
            "time_increment": 1,
            "fields": META_INSIGHT_FIELDS,
            "time_range": f'{{"since":"{since_date}","until":"{until_date}"}}',
            "limit": 500,
        }
        for row in _paginate_graph_api(f"{base_url}/insights", params):
            yield normalize_meta_insight_row(row)

    return meta_ads, meta_insights


def run_meta_pipeline(db: Database | None = None, lookback_days: int | None = None) -> dict[str, Any]:
    """Run the Meta Marketing API dlt pipeline into DuckDB `raw` schema."""
    settings = get_settings()
    if not settings.meta_configured:
        raise ConnectorNotConfiguredError(
            "Meta Marketing API is not configured. Set META_ACCESS_TOKEN and META_AD_ACCOUNT_ID in .env."
        )

    target_db = db or get_db()
    target_db.init_schema()

    days = lookback_days if lookback_days is not None else settings.meta_lookback_days
    meta_ads, meta_insights = build_meta_dlt_resources(
        access_token=settings.meta_access_token,
        ad_account_id=settings.meta_ad_account_id,
        api_version=settings.meta_api_version,
        lookback_days=days,
    )

    pipeline = dlt.pipeline(
        pipeline_name="open_creative_analytics_meta",
        destination=dlt.destinations.duckdb(str(target_db.db_path)),
        dataset_name="raw",
    )
    load_info = pipeline.run([meta_ads, meta_insights])
    return {
        "platform": "meta",
        "lookback_days": days,
        "load_id": str(load_info.loads_ids[0]) if load_info.loads_ids else "",
        "has_failed_jobs": load_info.has_failed_jobs,
    }
