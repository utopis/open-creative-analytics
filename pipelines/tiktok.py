"""TikTok Business API ingestion pipeline (dlt-backed, paginated AUCTION_AD report).

Pulls ad metadata (`raw.tiktok_ads`) from `/ad/get/` and daily ad-level video & conversion
insights (`raw.tiktok_insights`) from `/report/integrated/get/` with pagination.

Configured strictly via environment variables:
  - TIKTOK_ACCESS_TOKEN
  - TIKTOK_ADVERTISER_ID
  - TIKTOK_API_VERSION (default v1.3)
  - TIKTOK_LOOKBACK_DAYS (default 28)

Never executes any network call unless credentials are explicitly configured.
"""

from __future__ import annotations

import json
from datetime import UTC, date, datetime, timedelta
from typing import Any, Iterator

import dlt
import httpx

from app.config import get_settings
from app.db import Database, get_db
from pipelines.meta import ConnectorNotConfiguredError

TIKTOK_METRICS = [
    "spend",
    "impressions",
    "clicks",
    "conversion",
    "complete_payment",
    "total_complete_payment_rate",
    "value_per_complete_payment",
    "complete_payment_roas",
    "video_play_actions",
    "video_watched_2s",
    "video_watched_6s",
    "video_views_p25",
    "video_views_p50",
    "video_views_p75",
    "video_views_p100",
]


def normalize_tiktok_insight_row(item: dict[str, Any]) -> dict[str, Any]:
    """Normalize a TikTok `/report/integrated/get/` row into raw.tiktok_insights schema."""
    dims = item.get("dimensions") or {}
    m = item.get("metrics") or {}

    spend = float(m.get("spend") or 0.0)
    conversions = int(float(m.get("complete_payment") or m.get("conversion") or 0))
    # Compute conversion value from ROAS * spend or value_per_complete_payment * conversions
    roas = float(m.get("complete_payment_roas") or 0.0)
    val_per = float(m.get("value_per_complete_payment") or 0.0)
    if roas > 0 and spend > 0:
        conversion_value = round(spend * roas, 2)
    else:
        conversion_value = round(conversions * val_per, 2)

    raw_day = str(dims.get("stat_time_day") or "")[:10]

    return {
        "ad_id": str(dims.get("ad_id") or ""),
        "date": raw_day,
        "spend": spend,
        "impressions": int(float(m.get("impressions") or 0)),
        "clicks": int(float(m.get("clicks") or 0)),
        "conversions": conversions,
        "conversion_value": conversion_value,
        "video_play_actions": int(float(m.get("video_play_actions") or 0)),
        "video_watched_2s": int(float(m.get("video_watched_2s") or 0)),
        "video_watched_6s": int(float(m.get("video_watched_6s") or 0)),
        "video_views_p25": int(float(m.get("video_views_p25") or 0)),
        "video_views_p50": int(float(m.get("video_views_p50") or 0)),
        "video_views_p75": int(float(m.get("video_views_p75") or 0)),
        "video_views_p100": int(float(m.get("video_views_p100") or 0)),
    }


def normalize_tiktok_ad_row(ad: dict[str, Any]) -> dict[str, Any]:
    """Normalize a TikTok `/ad/get/` item into raw.tiktok_ads schema."""
    return {
        "ad_id": str(ad["ad_id"]),
        "ad_name": str(ad.get("ad_name") or ad["ad_id"]),
        "adgroup_id": str(ad.get("adgroup_id") or ""),
        "adgroup_name": str(ad.get("adgroup_name") or ""),
        "campaign_id": str(ad.get("campaign_id") or ""),
        "campaign_name": str(ad.get("campaign_name") or ""),
        "creative_id": str(ad.get("video_id") or ad.get("ad_id")),
        "status": str(ad.get("operation_status") or ad.get("secondary_status") or "ACTIVE"),
        "thumbnail_url": str(ad.get("image_ids", [""])[0] if isinstance(ad.get("image_ids"), list) and ad.get("image_ids") else ""),
        "preview_style": "",
        "video_duration_sec": 0.0,
        "media_type": "video" if ad.get("video_id") else "image",
        "destination_url": str(ad.get("landing_page_url") or ""),
        "created_time": ad.get("create_time") or datetime.now(UTC).isoformat(),
        "updated_at": datetime.now(UTC).isoformat(),
    }


def _paginate_tiktok_api(
    url: str,
    access_token: str,
    params: dict[str, Any],
    timeout: float = 30.0,
) -> Iterator[dict[str, Any]]:
    """Iterate through all pages of a TikTok Business API endpoint."""
    headers = {"Access-Token": access_token}
    page = 1
    page_size = int(params.get("page_size", 200))

    with httpx.Client(timeout=timeout) as client:
        while True:
            req_params = {**params, "page": page, "page_size": page_size}
            resp = client.get(url, headers=headers, params=req_params)
            resp.raise_for_status()
            payload = resp.json()
            if payload.get("code") != 0:
                raise RuntimeError(f"TikTok API error {payload.get('code')}: {payload.get('message')}")
            data = payload.get("data") or {}
            items = data.get("list") or []
            for item in items:
                yield item
            page_info = data.get("page_info") or {}
            total_pages = int(page_info.get("total_page") or 1)
            if page >= total_pages or not items:
                break
            page += 1


def build_tiktok_dlt_resources(
    access_token: str,
    advertiser_id: str,
    api_version: str = "v1.3",
    lookback_days: int = 28,
) -> tuple[Any, Any]:
    """Construct dlt resources for TikTok ads and daily AUCTION_AD integrated reports."""
    base_url = f"https://business-api.tiktok.com/open_api/{api_version}"
    start_date = (date.today() - timedelta(days=lookback_days)).isoformat()
    end_date = date.today().isoformat()

    @dlt.resource(name="tiktok_ads", write_disposition="merge", primary_key="ad_id")
    def tiktok_ads() -> Iterator[dict[str, Any]]:
        params = {"advertiser_id": advertiser_id, "page_size": 200}
        for ad in _paginate_tiktok_api(f"{base_url}/ad/get/", access_token, params):
            yield normalize_tiktok_ad_row(ad)

    @dlt.resource(name="tiktok_insights", write_disposition="merge", primary_key=["ad_id", "date"])
    def tiktok_insights() -> Iterator[dict[str, Any]]:
        params = {
            "advertiser_id": advertiser_id,
            "report_type": "BASIC",
            "data_level": "AUCTION_AD",
            "dimensions": json.dumps(["ad_id", "stat_time_day"]),
            "metrics": json.dumps(TIKTOK_METRICS),
            "start_date": start_date,
            "end_date": end_date,
            "page_size": 500,
        }
        for row in _paginate_tiktok_api(f"{base_url}/report/integrated/get/", access_token, params):
            yield normalize_tiktok_insight_row(row)

    return tiktok_ads, tiktok_insights


def run_tiktok_pipeline(db: Database | None = None, lookback_days: int | None = None) -> dict[str, Any]:
    """Run the TikTok Business API dlt pipeline into DuckDB `raw` schema."""
    settings = get_settings()
    if not settings.tiktok_configured:
        raise ConnectorNotConfiguredError(
            "TikTok Business API is not configured. Set TIKTOK_ACCESS_TOKEN and TIKTOK_ADVERTISER_ID in .env."
        )

    target_db = db or get_db()
    target_db.init_schema()

    days = lookback_days if lookback_days is not None else settings.tiktok_lookback_days
    tiktok_ads, tiktok_insights = build_tiktok_dlt_resources(
        access_token=settings.tiktok_access_token,
        advertiser_id=settings.tiktok_advertiser_id,
        api_version=settings.tiktok_api_version,
        lookback_days=days,
    )

    pipeline = dlt.pipeline(
        pipeline_name="open_creative_analytics_tiktok",
        destination=dlt.destinations.duckdb(str(target_db.db_path)),
        dataset_name="raw",
    )
    load_info = pipeline.run([tiktok_ads, tiktok_insights])
    return {
        "platform": "tiktok",
        "lookback_days": days,
        "load_id": str(load_info.loads_ids[0]) if load_info.loads_ids else "",
        "has_failed_jobs": load_info.has_failed_jobs,
    }
