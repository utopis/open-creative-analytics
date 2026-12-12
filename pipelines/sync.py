"""Unified live sync orchestrator: runs configured Meta/TikTok dlt pipelines + auto-tag + SQL models.

Can be scheduled via cron / GitHub Actions: `python -m pipelines.sync`
"""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from app.config import get_settings
from app.db import Database, get_db
from app.models_runner import run_sql_models
from app.parser import auto_tag_creatives
from pipelines.meta import ConnectorNotConfiguredError, run_meta_pipeline
from pipelines.tiktok import run_tiktok_pipeline


def run_live_sync(db: Database | None = None, lookback_days: int | None = None) -> dict[str, Any]:
    """Run all configured live ad platform connectors, auto-tag new ads, and rebuild SQL models."""
    settings = get_settings()
    if not settings.any_live_configured:
        raise ConnectorNotConfiguredError(
            "No live connectors configured. Set Meta or TikTok credentials in .env or Settings first."
        )

    target_db = db or get_db()
    target_db.init_schema()

    # If transitioning from demo data to live data, clear demo rows first
    if target_db.get_meta("data_mode") == "demo":
        with target_db.connect() as conn:
            conn.execute("DELETE FROM raw.meta_insights")
            conn.execute("DELETE FROM raw.meta_ads")
            conn.execute("DELETE FROM raw.tiktok_insights")
            conn.execute("DELETE FROM raw.tiktok_ads")
            conn.execute("DELETE FROM creative_tags")

    results: list[dict[str, Any]] = []
    if settings.meta_configured:
        results.append(run_meta_pipeline(db=target_db, lookback_days=lookback_days))
    if settings.tiktok_configured:
        results.append(run_tiktok_pipeline(db=target_db, lookback_days=lookback_days))

    tag_summary = auto_tag_creatives(target_db, overwrite_manual=False)
    models = run_sql_models(target_db)

    target_db.set_meta("data_mode", "live")
    target_db.set_meta("last_synced_at", datetime.now(UTC).isoformat())

    return {
        "mode": "live",
        "pipelines": results,
        "auto_tag": tag_summary,
        "models_executed": models,
    }


if __name__ == "__main__":
    print(run_live_sync())
