"""Optional Slack webhook alerts for creative winners & fatigued top spenders."""

from __future__ import annotations

from typing import Any

import httpx

from app.config import get_settings
from app.db import Database


def find_winner_and_fatigue_alerts(db: Database, min_spend: float | None = None) -> dict[str, list[dict[str, Any]]]:
    """Identify winners (CPA <= 70% of account median after min_spend) and fatigued spenders."""
    threshold = min_spend if min_spend is not None else get_settings().alert_min_spend

    median_row = db.query_one(
        """
        SELECT MEDIAN(cpa) AS median_cpa
        FROM analytics.creative_kpis
        WHERE spend >= ? AND cpa IS NOT NULL
        """,
        [threshold],
    )
    median_cpa = median_row["median_cpa"] if median_row and median_row["median_cpa"] else None

    winners: list[dict[str, Any]] = []
    if median_cpa:
        winners = db.query(
            """
            SELECT creative_key, platform, ad_name, angle, format, spend, cpa, roas, hook_rate, hold_rate
            FROM analytics.creative_kpis
            WHERE spend >= ? AND cpa IS NOT NULL AND cpa <= ?
            ORDER BY cpa ASC
            LIMIT 10
            """,
            [threshold, median_cpa * 0.70],
        )

    fatigued = db.query(
        """
        SELECT creative_key, platform, ad_name, angle, format, spend, cpa, roas,
               ctr_decay_pct, hook_decay_pct, fatigue_status
        FROM analytics.creative_kpis
        WHERE spend >= ? AND fatigue_status = 'fatigued'
        ORDER BY spend DESC
        LIMIT 10
        """,
        [threshold],
    )

    return {"winners": winners, "fatigued": fatigued}


def send_slack_digest(db: Database) -> dict[str, Any]:
    """Send a Slack alert digest ONLY if SLACK_WEBHOOK_URL is configured."""
    settings = get_settings()
    if not settings.slack_configured:
        return {"sent": False, "reason": "SLACK_WEBHOOK_URL not configured"}

    alerts = find_winner_and_fatigue_alerts(db)
    lines = ["*Open Creative Analytics — Creative Intelligence Digest*"]
    if alerts["winners"]:
        lines.append("\n*Winners to Scale (CPA >30% better than median):*")
        for w in alerts["winners"][:5]:
            lines.append(
                f"• [{w['platform'].upper()}] `{w['ad_name']}` — Spend ${w['spend']:,.0f} | CPA ${w['cpa']:.2f} | ROAS {w['roas']:.2f}x"
            )
    if alerts["fatigued"]:
        lines.append("\n*Fatigue Alerts (CTR/Hook Decay):*")
        for f in alerts["fatigued"][:5]:
            ctr_d = (f.get("ctr_decay_pct") or 0) * 100
            lines.append(
                f"• [{f['platform'].upper()}] `{f['ad_name']}` — Spend ${f['spend']:,.0f} | CTR Decay -{ctr_d:.1f}%"
            )

    payload = {"text": "\n".join(lines)}
    resp = httpx.post(settings.slack_webhook_url, json=payload, timeout=15.0)
    resp.raise_for_status()
    return {"sent": True, "winners_count": len(alerts["winners"]), "fatigued_count": len(alerts["fatigued"])}
