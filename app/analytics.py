"""Analytical query engine over DuckDB SQL models with date/taxonomy filtering & CSV export."""

from __future__ import annotations

import csv
import io
import json
import math
from dataclasses import dataclass
from datetime import date, datetime
from typing import Any

from app.db import Database
from app.models_runner import run_sql_models

ALLOWED_BREAKDOWN_DIMS = {"angle", "hook_type", "format", "creator", "landing_page", "platform"}
ALLOWED_PLATFORMS = {"all", "meta", "tiktok"}
ALLOWED_FATIGUE_STATUSES = {"all", "healthy", "watch", "fatigued", "insufficient_data"}
ALLOWED_SORT_DIRS = {"asc", "desc"}

ALLOWED_SORT_COLUMNS = {
    "spend",
    "purchase_value",
    "roas",
    "cpa",
    "hook_rate",
    "hold_rate",
    "ctr",
    "cpc",
    "cpm",
    "aov",
    "purchases",
    "impressions",
    "clicks",
    "spend_share",
    "ctr_decay_pct",
    "hook_decay_pct",
    "active_days",
    "ad_name",
}


@dataclass
class FilterParams:
    start_date: str | None = None
    end_date: str | None = None
    platform: str | None = None
    angle: str | None = None
    hook_type: str | None = None
    format: str | None = None
    creator: str | None = None
    landing_page: str | None = None
    status: str | None = None
    fatigue_status: str | None = None
    search: str | None = None


def _clean_val(val: Any) -> Any:
    if isinstance(val, (date, datetime)):
        return val.isoformat()
    if isinstance(val, float):
        if math.isnan(val) or math.isinf(val):
            return None
        return round(val, 6)
    return val


def _clean_row(row: dict[str, Any]) -> dict[str, Any]:
    return {k: _clean_val(v) for k, v in row.items()}


def _parse_preview(preview_style: str | None) -> dict[str, Any]:
    if not preview_style:
        return {}
    try:
        parsed = json.loads(preview_style)
        return parsed if isinstance(parsed, dict) else {}
    except (ValueError, TypeError):
        return {}


def _creative_recommendation(row: dict[str, Any]) -> str:
    fatigue = row.get("fatigue_status")
    hook = row.get("hook_rate")
    hold = row.get("hold_rate")
    roas = row.get("roas") or 0.0
    spend = row.get("spend") or 0.0

    if fatigue == "insufficient_data":
        return "Gathering Data (<14d)"
    if fatigue == "fatigued":
        return "Refresh Creative (Fatigued)"
    if hook is not None and hold is not None:
        if hook >= 0.36 and hold < 0.22:
            return "Iterate Body & CTA (Strong Hook)"
        if hook < 0.26 and hold >= 0.35 and roas >= 2.2:
            return "Test 3 New Hooks (Hidden Gem)"
    if fatigue == "watch":
        return "Monitor Early Decay"
    if roas >= 2.8 and spend >= 2000:
        return "Scale Winner"
    if roas >= 2.2:
        return "Steady Performer"
    return "Optimize or Pause"


def validate_iso_date(value: str | None, field_name: str) -> str | None:
    """Validate an optional ISO-8601 calendar date (YYYY-MM-DD)."""
    if value is None or value.strip() == "":
        return None
    cleaned = value.strip()
    try:
        parsed = date.fromisoformat(cleaned)
    except ValueError as exc:
        raise ValueError(f"Invalid {field_name} '{cleaned}'; expected YYYY-MM-DD") from exc
    return parsed.isoformat()


def validate_filters(filters: FilterParams) -> None:
    """Validate date and enum fields on FilterParams, raising ValueError on invalid input."""
    start = validate_iso_date(filters.start_date, "start_date")
    end = validate_iso_date(filters.end_date, "end_date")
    filters.start_date = start
    filters.end_date = end
    if start and end and start > end:
        raise ValueError("start_date cannot be after end_date")
    if filters.platform is not None and filters.platform.strip() != "":
        if filters.platform.strip().lower() not in ALLOWED_PLATFORMS:
            raise ValueError(
                f"Invalid platform '{filters.platform}'; expected one of: all, meta, tiktok"
            )
    if filters.fatigue_status is not None and filters.fatigue_status.strip() != "":
        if filters.fatigue_status.strip().lower() not in ALLOWED_FATIGUE_STATUSES:
            raise ValueError(
                f"Invalid fatigue_status '{filters.fatigue_status}'; expected one of: "
                "all, healthy, watch, fatigued, insufficient_data"
            )


def validate_dimension(dimension: str) -> str:
    dim = (dimension or "").strip()
    if dim not in ALLOWED_BREAKDOWN_DIMS:
        raise ValueError(
            f"Invalid dimension '{dimension}'; expected one of: {', '.join(sorted(ALLOWED_BREAKDOWN_DIMS))}"
        )
    return dim


def validate_sort(sort_by: str, sort_dir: str) -> tuple[str, str]:
    col = (sort_by or "spend").strip()
    if col not in ALLOWED_SORT_COLUMNS:
        raise ValueError(
            f"Invalid sort_by '{sort_by}'; expected one of: {', '.join(sorted(ALLOWED_SORT_COLUMNS))}"
        )
    direction = (sort_dir or "desc").strip().lower()
    if direction not in ALLOWED_SORT_DIRS:
        raise ValueError(f"Invalid sort_dir '{sort_dir}'; expected 'asc' or 'desc'")
    return col, direction.upper()


def _build_where(filters: FilterParams, alias: str = "d") -> tuple[str, list[Any]]:
    validate_filters(filters)
    clauses: list[str] = ["1=1"]
    params: list[Any] = []

    if filters.start_date:
        clauses.append(f"{alias}.date >= CAST(? AS DATE)")
        params.append(filters.start_date)
    if filters.end_date:
        clauses.append(f"{alias}.date <= CAST(? AS DATE)")
        params.append(filters.end_date)
    if filters.platform and filters.platform.lower() != "all":
        clauses.append(f"{alias}.platform = ?")
        params.append(filters.platform.lower())
    if filters.angle and filters.angle != "all":
        clauses.append(f"{alias}.angle = ?")
        params.append(filters.angle)
    if filters.hook_type and filters.hook_type != "all":
        clauses.append(f"{alias}.hook_type = ?")
        params.append(filters.hook_type)
    if filters.format and filters.format != "all":
        clauses.append(f"{alias}.format = ?")
        params.append(filters.format)
    if filters.creator and filters.creator != "all":
        clauses.append(f"{alias}.creator = ?")
        params.append(filters.creator)
    if filters.landing_page and filters.landing_page != "all":
        clauses.append(f"{alias}.landing_page = ?")
        params.append(filters.landing_page)
    if filters.status and filters.status.lower() != "all":
        clauses.append(f"{alias}.status = ?")
        params.append(filters.status.upper())
    if filters.search and filters.search.strip():
        q = f"%{filters.search.strip().lower()}%"
        clauses.append(
            f"(LOWER({alias}.ad_name) LIKE ? OR LOWER({alias}.angle) LIKE ? "
            f"OR LOWER({alias}.creator) LIKE ? OR LOWER({alias}.campaign_name) LIKE ?)"
        )
        params.extend([q, q, q, q])

    return " AND ".join(clauses), params


def get_date_bounds(db: Database) -> dict[str, str | None]:
    row = db.query_one("SELECT MIN(date) AS min_date, MAX(date) AS max_date FROM analytics.creative_daily")
    if not row:
        return {"min_date": None, "max_date": None}
    return {"min_date": _clean_val(row["min_date"]), "max_date": _clean_val(row["max_date"])}


def get_overview(db: Database, filters: FilterParams) -> dict[str, Any]:
    where_sql, params = _build_where(filters, alias="d")

    kpi_row = db.query_one(
        f"""
        SELECT
            COALESCE(SUM(d.spend), 0.0) AS total_spend,
            COALESCE(SUM(d.purchase_value), 0.0) AS total_revenue,
            COALESCE(SUM(d.purchases), 0) AS purchases,
            COALESCE(SUM(d.impressions), 0) AS impressions,
            COALESCE(SUM(d.clicks), 0) AS clicks,
            COUNT(DISTINCT d.creative_key) AS active_creatives,
            CAST(SUM(CASE WHEN d.media_type = 'video' THEN d.video_3s_views ELSE 0 END) AS DOUBLE)
                / NULLIF(SUM(CASE WHEN d.media_type = 'video' THEN d.impressions ELSE 0 END), 0) AS hook_rate,
            CAST(SUM(CASE WHEN d.media_type = 'video' THEN d.video_thruplays ELSE 0 END) AS DOUBLE)
                / NULLIF(SUM(CASE WHEN d.media_type = 'video' THEN d.video_3s_views ELSE 0 END), 0) AS hold_rate,
            CAST(SUM(d.clicks) AS DOUBLE) / NULLIF(SUM(d.impressions), 0) AS ctr,
            SUM(d.spend) / NULLIF(SUM(d.clicks), 0) AS cpc,
            (SUM(d.spend) / NULLIF(SUM(d.impressions), 0)) * 1000.0 AS cpm,
            SUM(d.spend) / NULLIF(SUM(d.purchases), 0) AS cpa,
            SUM(d.purchase_value) / NULLIF(SUM(d.spend), 0) AS roas,
            SUM(d.purchase_value) / NULLIF(SUM(d.purchases), 0) AS aov
        FROM analytics.creative_daily d
        WHERE {where_sql}
        """,
        params,
    )

    daily_rows = db.query(
        f"""
        SELECT
            d.date,
            SUM(d.spend) AS spend,
            SUM(d.purchase_value) AS purchase_value,
            SUM(d.purchases) AS purchases,
            SUM(d.impressions) AS impressions,
            SUM(d.clicks) AS clicks,
            CAST(SUM(CASE WHEN d.media_type = 'video' THEN d.video_3s_views ELSE 0 END) AS DOUBLE)
                / NULLIF(SUM(CASE WHEN d.media_type = 'video' THEN d.impressions ELSE 0 END), 0) AS hook_rate,
            CAST(SUM(CASE WHEN d.media_type = 'video' THEN d.video_thruplays ELSE 0 END) AS DOUBLE)
                / NULLIF(SUM(CASE WHEN d.media_type = 'video' THEN d.video_3s_views ELSE 0 END), 0) AS hold_rate,
            CAST(SUM(d.clicks) AS DOUBLE) / NULLIF(SUM(d.impressions), 0) AS ctr,
            SUM(d.spend) / NULLIF(SUM(d.purchases), 0) AS cpa,
            SUM(d.purchase_value) / NULLIF(SUM(d.spend), 0) AS roas,
            (SUM(d.spend) / NULLIF(SUM(d.impressions), 0)) * 1000.0 AS cpm
        FROM analytics.creative_daily d
        WHERE {where_sql}
        GROUP BY d.date
        ORDER BY d.date ASC
        """,
        params,
    )

    fatigue_counts = db.query(
        f"""
        SELECT k.fatigue_status, COUNT(*) AS cnt
        FROM analytics.creative_kpis k
        WHERE k.creative_key IN (SELECT DISTINCT d.creative_key FROM analytics.creative_daily d WHERE {where_sql})
        GROUP BY k.fatigue_status
        """,
        params,
    )
    fatigue_map = {r["fatigue_status"]: int(r["cnt"]) for r in fatigue_counts}

    summary = _clean_row(kpi_row or {})
    summary["fatigued_count"] = fatigue_map.get("fatigued", 0)
    summary["watch_count"] = fatigue_map.get("watch", 0)
    summary["healthy_count"] = fatigue_map.get("healthy", 0)
    summary["insufficient_data_count"] = fatigue_map.get("insufficient_data", 0)

    return {
        "summary": summary,
        "daily_trend": [_clean_row(r) for r in daily_rows],
        "date_bounds": get_date_bounds(db),
    }


def get_creatives(
    db: Database,
    filters: FilterParams,
    sort_by: str = "spend",
    sort_dir: str = "desc",
) -> list[dict[str, Any]]:
    where_sql, params = _build_where(filters, alias="d")
    order_col, direction = validate_sort(sort_by, sort_dir)

    fatigue_clause = ""
    extra_params: list[Any] = []
    if filters.fatigue_status and filters.fatigue_status.strip().lower() != "all":
        fatigue_clause = "WHERE f.fatigue_status = ?"
        extra_params.append(filters.fatigue_status.strip().lower())

    rows = db.query(
        f"""
        WITH scoped AS (
            SELECT
                d.creative_key,
                ANY_VALUE(d.platform) AS platform,
                ANY_VALUE(d.ad_id) AS ad_id,
                ANY_VALUE(d.ad_name) AS ad_name,
                ANY_VALUE(d.adset_name) AS adset_name,
                ANY_VALUE(d.campaign_name) AS campaign_name,
                ANY_VALUE(d.creative_id) AS creative_id,
                ANY_VALUE(d.status) AS status,
                ANY_VALUE(d.thumbnail_url) AS thumbnail_url,
                ANY_VALUE(d.preview_style) AS preview_style,
                ANY_VALUE(d.video_duration_sec) AS video_duration_sec,
                ANY_VALUE(d.media_type) AS media_type,
                ANY_VALUE(d.destination_url) AS destination_url,
                ANY_VALUE(d.angle) AS angle,
                ANY_VALUE(d.hook_type) AS hook_type,
                ANY_VALUE(d.format) AS format,
                ANY_VALUE(d.creator) AS creator,
                ANY_VALUE(d.landing_page) AS landing_page,
                ANY_VALUE(d.notes) AS notes,
                ANY_VALUE(d.is_manual_override) AS is_manual_override,
                MIN(d.date) AS window_first_date,
                MAX(d.date) AS window_last_date,
                COUNT(*) AS window_days,
                SUM(d.spend) AS spend,
                SUM(d.impressions) AS impressions,
                SUM(d.clicks) AS clicks,
                SUM(d.purchases) AS purchases,
                SUM(d.purchase_value) AS purchase_value,
                SUM(d.video_play_actions) AS video_play_actions,
                SUM(d.video_3s_views) AS video_3s_views,
                SUM(d.video_thruplays) AS video_thruplays,
                SUM(d.video_p25_watched) AS video_p25_watched,
                SUM(d.video_p50_watched) AS video_p50_watched,
                SUM(d.video_p75_watched) AS video_p75_watched,
                SUM(d.video_p100_watched) AS video_p100_watched
            FROM analytics.creative_daily d
            WHERE {where_sql}
            GROUP BY d.creative_key
        ),
        enriched AS (
            SELECT
                s.*,
                CASE WHEN s.media_type = 'video'
                    THEN CAST(s.video_3s_views AS DOUBLE) / NULLIF(s.impressions, 0)
                    ELSE NULL END AS hook_rate,
                CASE WHEN s.media_type = 'video'
                    THEN CAST(s.video_thruplays AS DOUBLE) / NULLIF(s.video_3s_views, 0)
                    ELSE NULL END AS hold_rate,
                CAST(s.clicks AS DOUBLE) / NULLIF(s.impressions, 0) AS ctr,
                s.spend / NULLIF(s.clicks, 0) AS cpc,
                (s.spend / NULLIF(s.impressions, 0)) * 1000.0 AS cpm,
                s.spend / NULLIF(s.purchases, 0) AS cpa,
                s.purchase_value / NULLIF(s.spend, 0) AS roas,
                s.purchase_value / NULLIF(s.purchases, 0) AS aov,
                s.spend / NULLIF(SUM(s.spend) OVER (), 0) AS spend_share,
                CASE WHEN s.media_type = 'video'
                    THEN CAST(s.video_p25_watched AS DOUBLE) / NULLIF(s.video_play_actions, 0)
                    ELSE NULL END AS video_p25_rate,
                CASE WHEN s.media_type = 'video'
                    THEN CAST(s.video_p50_watched AS DOUBLE) / NULLIF(s.video_play_actions, 0)
                    ELSE NULL END AS video_p50_rate,
                CASE WHEN s.media_type = 'video'
                    THEN CAST(s.video_p75_watched AS DOUBLE) / NULLIF(s.video_play_actions, 0)
                    ELSE NULL END AS video_p75_rate,
                CASE WHEN s.media_type = 'video'
                    THEN CAST(s.video_p100_watched AS DOUBLE) / NULLIF(s.video_play_actions, 0)
                    ELSE NULL END AS video_p100_rate,
                k.active_days,
                k.first_active_date,
                k.last_active_date,
                k.first_7d_ctr,
                k.last_7d_ctr,
                k.ctr_decay_pct,
                k.first_7d_hook_rate,
                k.last_7d_hook_rate,
                k.hook_decay_pct,
                k.first_7d_cpa,
                k.last_7d_cpa,
                k.cpa_change_pct,
                k.fatigue_status
            FROM scoped s
            LEFT JOIN analytics.creative_kpis k
                ON s.creative_key = k.creative_key
        )
        SELECT *
        FROM enriched f
        {fatigue_clause}
        ORDER BY {order_col} {direction} NULLS LAST
        """,
        params + extra_params,
    )

    result: list[dict[str, Any]] = []
    for r in rows:
        cleaned = _clean_row(r)
        cleaned["preview"] = _parse_preview(cleaned.get("preview_style"))
        cleaned["recommendation"] = _creative_recommendation(cleaned)
        result.append(cleaned)
    return result


def get_creative_detail(
    db: Database,
    creative_key: str,
    start_date: str | None = None,
    end_date: str | None = None,
) -> dict[str, Any] | None:
    clean_start = validate_iso_date(start_date, "start_date")
    clean_end = validate_iso_date(end_date, "end_date")
    if clean_start and clean_end and clean_start > clean_end:
        raise ValueError("start_date cannot be after end_date")

    creatives = get_creatives(db, FilterParams(start_date=clean_start, end_date=clean_end))
    target = next((c for c in creatives if c["creative_key"] == creative_key), None)
    if not target:
        # Try lifetime if excluded by narrow date filter
        all_creatives = get_creatives(db, FilterParams())
        target = next((c for c in all_creatives if c["creative_key"] == creative_key), None)
        if not target:
            return None

    date_clauses = ["creative_key = ?"]
    params: list[Any] = [creative_key]
    if clean_start:
        date_clauses.append("date >= CAST(? AS DATE)")
        params.append(clean_start)
    if clean_end:
        date_clauses.append("date <= CAST(? AS DATE)")
        params.append(clean_end)

    daily = db.query(
        f"""
        SELECT
            date, day_number, spend, impressions, clicks, purchases, purchase_value,
            video_play_actions, video_3s_views, video_thruplays,
            video_p25_watched, video_p50_watched, video_p75_watched, video_p100_watched,
            hook_rate, hold_rate, ctr, cpc, cpm, cpa, roas, aov
        FROM analytics.creative_daily
        WHERE {' AND '.join(date_clauses)}
        ORDER BY date ASC
        """,
        params,
    )

    # Retention funnel stages
    funnel: list[dict[str, Any]] = []
    if target.get("media_type") == "video":
        plays = target.get("video_play_actions") or 0
        impr = target.get("impressions") or 1
        funnel = [
            {"stage": "Impressions", "count": impr, "pct": 1.0},
            {"stage": "Video Plays", "count": plays, "pct": round(plays / impr, 4) if impr else 0},
            {"stage": "3s / 2s Hook", "count": target.get("video_3s_views") or 0, "pct": target.get("hook_rate") or 0},
            {"stage": "25% Watched", "count": target.get("video_p25_watched") or 0, "pct": target.get("video_p25_rate") or 0},
            {"stage": "50% Watched", "count": target.get("video_p50_watched") or 0, "pct": target.get("video_p50_rate") or 0},
            {"stage": "75% Watched", "count": target.get("video_p75_watched") or 0, "pct": target.get("video_p75_rate") or 0},
            {"stage": "ThruPlay / 6s", "count": target.get("video_thruplays") or 0, "pct": target.get("hold_rate") or 0},
            {"stage": "100% Watched", "count": target.get("video_p100_watched") or 0, "pct": target.get("video_p100_rate") or 0},
        ]

    return {
        "creative": target,
        "daily": [_clean_row(r) for r in daily],
        "retention_funnel": funnel,
    }


def update_creative_tags(
    db: Database,
    creative_key: str,
    angle: str | None = None,
    hook_type: str | None = None,
    format: str | None = None,
    creator: str | None = None,
    landing_page: str | None = None,
    notes: str | None = None,
) -> dict[str, Any] | None:
    existing = db.query_one("SELECT * FROM creative_tags WHERE creative_key = ?", [creative_key])
    if not existing:
        # Check if creative exists in creative_daily
        found = db.query_one(
            "SELECT platform, ad_id FROM analytics.creative_daily WHERE creative_key = ? LIMIT 1",
            [creative_key],
        )
        if not found:
            return None
        existing = {
            "creative_key": creative_key,
            "platform": found["platform"],
            "ad_id": found["ad_id"],
            "angle": "Untagged",
            "hook_type": "Untagged",
            "format": "Untagged",
            "creator": "Untagged",
            "landing_page": "Untagged",
            "notes": "",
        }

    new_angle = angle.strip() if angle is not None and angle.strip() else existing["angle"]
    new_hook = hook_type.strip() if hook_type is not None and hook_type.strip() else existing["hook_type"]
    new_format = format.strip() if format is not None and format.strip() else existing["format"]
    new_creator = creator.strip() if creator is not None and creator.strip() else existing["creator"]
    new_lp = landing_page.strip() if landing_page is not None and landing_page.strip() else existing["landing_page"]
    new_notes = notes.strip() if notes is not None else (existing.get("notes") or "")

    db.execute(
        """
        INSERT INTO creative_tags (
            creative_key, platform, ad_id, angle, hook_type, format,
            creator, landing_page, notes, is_manual_override, updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, TRUE, now())
        ON CONFLICT (creative_key) DO UPDATE SET
            angle = excluded.angle,
            hook_type = excluded.hook_type,
            format = excluded.format,
            creator = excluded.creator,
            landing_page = excluded.landing_page,
            notes = excluded.notes,
            is_manual_override = TRUE,
            updated_at = excluded.updated_at
        """,
        [
            creative_key,
            existing["platform"],
            existing["ad_id"],
            new_angle,
            new_hook,
            new_format,
            new_creator,
            new_lp,
            new_notes,
        ],
    )

    # Re-materialize SQL models so creative_daily, creative_kpis, angle_kpis reflect updated tags
    run_sql_models(db)
    detail = get_creative_detail(db, creative_key)
    return detail["creative"] if detail else None


def get_breakdown(db: Database, dimension: str, filters: FilterParams) -> list[dict[str, Any]]:
    dim = validate_dimension(dimension)
    where_sql, params = _build_where(filters, alias="d")

    rows = db.query(
        f"""
        WITH base AS (
            SELECT
                d.{dim} AS group_name,
                COUNT(DISTINCT d.creative_key) AS creative_count,
                SUM(d.spend) AS spend,
                SUM(d.impressions) AS impressions,
                SUM(d.clicks) AS clicks,
                SUM(d.purchases) AS purchases,
                SUM(d.purchase_value) AS purchase_value,
                SUM(CASE WHEN d.media_type = 'video' THEN d.impressions ELSE 0 END) AS video_impressions,
                SUM(CASE WHEN d.media_type = 'video' THEN d.video_3s_views ELSE 0 END) AS video_3s_views,
                SUM(CASE WHEN d.media_type = 'video' THEN d.video_thruplays ELSE 0 END) AS video_thruplays
            FROM analytics.creative_daily d
            WHERE {where_sql}
            GROUP BY d.{dim}
        )
        SELECT
            group_name,
            creative_count,
            spend,
            impressions,
            clicks,
            purchases,
            purchase_value,
            CAST(video_3s_views AS DOUBLE) / NULLIF(video_impressions, 0) AS hook_rate,
            CAST(video_thruplays AS DOUBLE) / NULLIF(video_3s_views, 0) AS hold_rate,
            CAST(clicks AS DOUBLE) / NULLIF(impressions, 0) AS ctr,
            spend / NULLIF(clicks, 0) AS cpc,
            (spend / NULLIF(impressions, 0)) * 1000.0 AS cpm,
            spend / NULLIF(purchases, 0) AS cpa,
            purchase_value / NULLIF(spend, 0) AS roas,
            purchase_value / NULLIF(purchases, 0) AS aov,
            spend / NULLIF(SUM(spend) OVER (), 0) AS spend_share
        FROM base
        ORDER BY spend DESC
        """,
        params,
    )
    return [_clean_row(r) for r in rows]


def get_fatigue_report(db: Database, filters: FilterParams, include_all: bool = False) -> dict[str, Any]:
    creatives = get_creatives(db, filters, sort_by="ctr_decay_pct", sort_dir="desc")
    if include_all:
        alerts = creatives
    else:
        alerts = [c for c in creatives if c.get("fatigue_status") in ("fatigued", "watch")]
    # Sort fatigued first, then watch, then by spend desc
    severity_rank = {"fatigued": 0, "watch": 1, "healthy": 2, "insufficient_data": 3}
    alerts.sort(key=lambda c: (severity_rank.get(c.get("fatigue_status", "healthy"), 9), -(c.get("spend") or 0)))

    where_sql, params = _build_where(filters, alias="d")
    curve = db.query(
        f"""
        SELECT
            d.day_number,
            COUNT(DISTINCT d.creative_key) AS active_creatives,
            SUM(d.spend) AS spend,
            CAST(SUM(CASE WHEN d.media_type = 'video' THEN d.video_3s_views ELSE 0 END) AS DOUBLE)
                / NULLIF(SUM(CASE WHEN d.media_type = 'video' THEN d.impressions ELSE 0 END), 0) AS hook_rate,
            CAST(SUM(CASE WHEN d.media_type = 'video' THEN d.video_thruplays ELSE 0 END) AS DOUBLE)
                / NULLIF(SUM(CASE WHEN d.media_type = 'video' THEN d.video_3s_views ELSE 0 END), 0) AS hold_rate,
            CAST(SUM(d.clicks) AS DOUBLE) / NULLIF(SUM(d.impressions), 0) AS ctr,
            SUM(d.spend) / NULLIF(SUM(d.purchases), 0) AS cpa,
            SUM(d.purchase_value) / NULLIF(SUM(d.spend), 0) AS roas
        FROM analytics.creative_daily d
        WHERE {where_sql} AND d.day_number <= 45
        GROUP BY d.day_number
        ORDER BY d.day_number ASC
        """,
        params,
    )

    return {
        "alerts": alerts,
        "fatigue_curve": [_clean_row(r) for r in curve],
        "counts": {
            "fatigued": sum(1 for c in creatives if c.get("fatigue_status") == "fatigued"),
            "watch": sum(1 for c in creatives if c.get("fatigue_status") == "watch"),
            "healthy": sum(1 for c in creatives if c.get("fatigue_status") == "healthy"),
            "insufficient_data": sum(1 for c in creatives if c.get("fatigue_status") == "insufficient_data"),
        },
    }


def get_platform_split(db: Database, filters: FilterParams) -> dict[str, Any]:
    # Ignore platform filter so Meta vs TikTok comparison always shows both unless explicitly narrowed
    split_filters = FilterParams(
        start_date=filters.start_date,
        end_date=filters.end_date,
        angle=filters.angle,
        hook_type=filters.hook_type,
        format=filters.format,
        creator=filters.creator,
        landing_page=filters.landing_page,
        status=filters.status,
    )
    where_sql, params = _build_where(split_filters, alias="d")

    summary = get_breakdown(db, "platform", split_filters)

    daily = db.query(
        f"""
        SELECT
            d.date,
            SUM(CASE WHEN d.platform = 'meta' THEN d.spend ELSE 0 END) AS meta_spend,
            SUM(CASE WHEN d.platform = 'tiktok' THEN d.spend ELSE 0 END) AS tiktok_spend,
            SUM(CASE WHEN d.platform = 'meta' THEN d.purchase_value ELSE 0 END)
                / NULLIF(SUM(CASE WHEN d.platform = 'meta' THEN d.spend ELSE 0 END), 0) AS meta_roas,
            SUM(CASE WHEN d.platform = 'tiktok' THEN d.purchase_value ELSE 0 END)
                / NULLIF(SUM(CASE WHEN d.platform = 'tiktok' THEN d.spend ELSE 0 END), 0) AS tiktok_roas,
            SUM(CASE WHEN d.platform = 'meta' THEN d.spend ELSE 0 END)
                / NULLIF(SUM(CASE WHEN d.platform = 'meta' THEN d.purchases ELSE 0 END), 0) AS meta_cpa,
            SUM(CASE WHEN d.platform = 'tiktok' THEN d.spend ELSE 0 END)
                / NULLIF(SUM(CASE WHEN d.platform = 'tiktok' THEN d.purchases ELSE 0 END), 0) AS tiktok_cpa,
            CAST(SUM(CASE WHEN d.platform = 'meta' AND d.media_type = 'video' THEN d.video_3s_views ELSE 0 END) AS DOUBLE)
                / NULLIF(SUM(CASE WHEN d.platform = 'meta' AND d.media_type = 'video' THEN d.impressions ELSE 0 END), 0) AS meta_hook_rate,
            CAST(SUM(CASE WHEN d.platform = 'tiktok' AND d.media_type = 'video' THEN d.video_3s_views ELSE 0 END) AS DOUBLE)
                / NULLIF(SUM(CASE WHEN d.platform = 'tiktok' AND d.media_type = 'video' THEN d.impressions ELSE 0 END), 0) AS tiktok_hook_rate,
            CAST(SUM(CASE WHEN d.platform = 'meta' THEN d.clicks ELSE 0 END) AS DOUBLE)
                / NULLIF(SUM(CASE WHEN d.platform = 'meta' THEN d.impressions ELSE 0 END), 0) AS meta_ctr,
            CAST(SUM(CASE WHEN d.platform = 'tiktok' THEN d.clicks ELSE 0 END) AS DOUBLE)
                / NULLIF(SUM(CASE WHEN d.platform = 'tiktok' THEN d.impressions ELSE 0 END), 0) AS tiktok_ctr
        FROM analytics.creative_daily d
        WHERE {where_sql}
        GROUP BY d.date
        ORDER BY d.date ASC
        """,
        params,
    )

    by_format = db.query(
        f"""
        SELECT
            d.platform,
            d.format,
            COUNT(DISTINCT d.creative_key) AS creative_count,
            SUM(d.spend) AS spend,
            SUM(d.purchase_value) AS purchase_value,
            SUM(d.purchases) AS purchases,
            SUM(d.spend) / NULLIF(SUM(d.purchases), 0) AS cpa,
            SUM(d.purchase_value) / NULLIF(SUM(d.spend), 0) AS roas,
            CAST(SUM(CASE WHEN d.media_type = 'video' THEN d.video_3s_views ELSE 0 END) AS DOUBLE)
                / NULLIF(SUM(CASE WHEN d.media_type = 'video' THEN d.impressions ELSE 0 END), 0) AS hook_rate,
            CAST(SUM(CASE WHEN d.media_type = 'video' THEN d.video_thruplays ELSE 0 END) AS DOUBLE)
                / NULLIF(SUM(CASE WHEN d.media_type = 'video' THEN d.video_3s_views ELSE 0 END), 0) AS hold_rate,
            CAST(SUM(d.clicks) AS DOUBLE) / NULLIF(SUM(d.impressions), 0) AS ctr
        FROM analytics.creative_daily d
        WHERE {where_sql}
        GROUP BY d.platform, d.format
        ORDER BY d.platform ASC, spend DESC
        """,
        params,
    )

    return {
        "platforms": summary,
        "daily_comparison": [_clean_row(r) for r in daily],
        "format_matrix": [_clean_row(r) for r in by_format],
    }


def get_compare(
    db: Database,
    creative_keys: list[str],
    start_date: str | None = None,
    end_date: str | None = None,
) -> dict[str, Any]:
    clean_start = validate_iso_date(start_date, "start_date")
    clean_end = validate_iso_date(end_date, "end_date")
    if clean_start and clean_end and clean_start > clean_end:
        raise ValueError("start_date cannot be after end_date")
    keys = [k.strip() for k in creative_keys if k.strip()][:4]
    if not keys:
        return {"creatives": [], "daily_series": [], "age_series": [], "retention_comparison": []}

    details: list[dict[str, Any]] = []
    for key in keys:
        d = get_creative_detail(db, key, start_date=clean_start, end_date=clean_end)
        if d:
            details.append(d)

    creatives = [d["creative"] for d in details]

    # Build aligned calendar-date series & ad-age series
    date_buckets: dict[str, dict[str, Any]] = {}
    age_buckets: dict[int, dict[str, Any]] = {}

    for idx, d in enumerate(details):
        slot = f"c{idx}"
        for row in d["daily"]:
            dt = str(row["date"])
            if dt not in date_buckets:
                date_buckets[dt] = {"date": dt}
            for metric in ("spend", "roas", "cpa", "hook_rate", "hold_rate", "ctr"):
                date_buckets[dt][f"{slot}_{metric}"] = row.get(metric)

            day_num = int(row["day_number"])
            if day_num <= 45:
                if day_num not in age_buckets:
                    age_buckets[day_num] = {"day_number": day_num}
                for metric in ("spend", "roas", "cpa", "hook_rate", "hold_rate", "ctr"):
                    age_buckets[day_num][f"{slot}_{metric}"] = row.get(metric)

    daily_series = [date_buckets[k] for k in sorted(date_buckets.keys())]
    age_series = [age_buckets[k] for k in sorted(age_buckets.keys())]

    retention_stages = [
        ("3s / 2s Hook", "hook_rate"),
        ("25% Watched", "video_p25_rate"),
        ("50% Watched", "video_p50_rate"),
        ("75% Watched", "video_p75_rate"),
        ("ThruPlay / 6s", "hold_rate"),
        ("100% Watched", "video_p100_rate"),
    ]
    retention_comparison: list[dict[str, Any]] = []
    for label, field in retention_stages:
        entry: dict[str, Any] = {"stage": label}
        for idx, c in enumerate(creatives):
            entry[f"c{idx}"] = c.get(field)
        retention_comparison.append(entry)

    return {
        "creatives": creatives,
        "daily_series": daily_series,
        "age_series": age_series,
        "retention_comparison": retention_comparison,
    }


def get_taxonomy_options(db: Database) -> dict[str, Any]:
    def distinct(col: str) -> list[str]:
        rows = db.query(f"SELECT DISTINCT {col} AS val FROM analytics.creative_daily WHERE {col} IS NOT NULL ORDER BY val ASC")
        return [str(r["val"]) for r in rows]

    return {
        "platforms": distinct("platform"),
        "angles": distinct("angle"),
        "hook_types": distinct("hook_type"),
        "formats": distinct("format"),
        "creators": distinct("creator"),
        "landing_pages": distinct("landing_page"),
        "statuses": distinct("status"),
        "date_bounds": get_date_bounds(db),
    }


def rows_to_csv(rows: list[dict[str, Any]], columns: list[tuple[str, str]]) -> str:
    """Serialize rows to CSV given [(field_key, header_label), ...]."""
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow([label for _, label in columns])
    for row in rows:
        writer.writerow([row.get(key, "") if row.get(key) is not None else "" for key, _ in columns])
    return buf.getvalue()
