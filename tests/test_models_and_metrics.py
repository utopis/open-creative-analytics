"""Tests for SQL transformation models, KPI formulas, naming parser, and pipeline guards."""

from __future__ import annotations

from datetime import date, timedelta
from pathlib import Path

import pytest

from app.db import Database
from app.models_runner import run_sql_models
from app.parser import auto_tag_creatives, parse_ad_name
from app.seed import seed_demo_data
from pipelines.meta import (
    ConnectorNotConfiguredError,
    normalize_meta_ad_row,
    normalize_meta_insight_row,
    run_meta_pipeline,
)
from pipelines.tiktok import (
    normalize_tiktok_ad_row,
    normalize_tiktok_insight_row,
    run_tiktok_pipeline,
)


def test_parse_ad_name_default_and_custom_regex():
    ad_name = "Tarnish-Proof Everyday|Bold Claim|UGC|Maya R.|/products/tennis-bracelet|V3"
    parsed = parse_ad_name(ad_name)
    assert parsed["angle"] == "Tarnish-Proof Everyday"
    assert parsed["hook_type"] == "Bold Claim"
    assert parsed["format"] == "UGC"
    assert parsed["creator"] == "Maya R."
    assert parsed["landing_page"] == "/products/tennis-bracelet"

    # Underscore-delimited naming convention
    underscore_name = "GlowSerum_FounderStory_Founder_Claire_V2"
    parsed2 = parse_ad_name(underscore_name)
    assert parsed2["angle"] == "GlowSerum"
    assert parsed2["hook_type"] == "FounderStory"
    assert parsed2["format"] == "Founder"
    assert parsed2["creator"] == "Claire"

    # Custom regex with named capture groups
    custom_pattern = r"^\[(?P<format>[^\]]+)\]\s*(?P<angle>[^-]+)-(?P<hook_type>[^-]+)-(?P<creator>.+)$"
    parsed3 = parse_ad_name("[Static] QuietLuxury-UsVsThem-Studio", pattern=custom_pattern)
    assert parsed3["format"] == "Static"
    assert parsed3["angle"] == "QuietLuxury"
    assert parsed3["hook_type"] == "UsVsThem"
    assert parsed3["creator"] == "Studio"


def test_sql_models_exact_metric_calculations(tmp_path: Path):
    """Verify exact Hook Rate, Hold Rate, CTR, CPC, CPM, CPA, ROAS, AOV, Spend Share, and Fatigue math."""
    db = Database(db_path=tmp_path / "metrics.duckdb")
    db.init_schema()

    # Insert 2 ads:
    # 1) meta video ad running 14 days: first 7 days strong (CTR 4%, Hook 50%), last 7 days fatigued (CTR 2%, Hook 30%)
    # 2) tiktok video ad running 14 days: steady performance
    db.execute(
        """
        INSERT INTO raw.meta_ads (ad_id, ad_name, media_type, status)
        VALUES ('m1', 'AngleA|Bold|UGC|Maya|/lp1|V1', 'video', 'ACTIVE')
        """
    )
    db.execute(
        """
        INSERT INTO raw.tiktok_ads (ad_id, ad_name, media_type, status)
        VALUES ('t1', 'AngleB|ASMR|Demo|Chloe|/lp2|V1', 'video', 'ACTIVE')
        """
    )

    start = date(2026, 1, 1)
    for idx in range(14):
        d = start + timedelta(days=idx)
        # First 7 days vs Last 7 days on Meta ad m1:
        # First 7 days: spend=100, impr=10000, clicks=400 (CTR 4%), 3s=5000 (Hook 50%), thruplays=2000 (Hold 40%), purchases=5, rev=500
        # Last 7 days:  spend=100, impr=10000, clicks=200 (CTR 2%), 3s=3000 (Hook 30%), thruplays=1200 (Hold 40%), purchases=2, rev=200
        if idx < 7:
            clicks, v3s, thru, purch, rev = 400, 5000, 2000, 5, 500.0
        else:
            clicks, v3s, thru, purch, rev = 200, 3000, 1200, 2, 200.0

        db.execute(
            """
            INSERT INTO raw.meta_insights VALUES (?, ?, 100.0, 10000, ?, ?, ?, 6000, ?, ?, 4000, 3000, 2000, 1000)
            """,
            [
                "m1",
                d,
                clicks,
                purch,
                rev,
                v3s,
                thru,
            ],
        )
        # TikTok ad t1: steady spend=50, impr=5000, clicks=100, conv=2, val=200, plays=3000, 2s=2000, 6s=800
        db.execute(
            """
            INSERT INTO raw.tiktok_insights VALUES (?, ?, 50.0, 5000, 100, 2, 200.0, 3000, 2000, 800, 1600, 1200, 900, 400)
            """,
            ["t1", d],
        )

    auto_tag_creatives(db, overwrite_manual=True)
    executed = run_sql_models(db)
    assert len(executed) == 7

    m1 = db.query_one("SELECT * FROM analytics.creative_kpis WHERE creative_key = 'meta:m1'")
    assert m1 is not None
    # Totals for m1 over 14 days:
    # spend = 1400, impr = 140000, clicks = 7*400 + 7*200 = 4200, 3s = 7*5000 + 7*3000 = 56000
    # thruplays = 7*2000 + 7*1200 = 22400, purchases = 7*5 + 7*2 = 49, revenue = 7*500 + 7*200 = 4900
    assert m1["spend"] == pytest.approx(1400.0)
    assert m1["hook_rate"] == pytest.approx(56000 / 140000)  # 0.40
    assert m1["hold_rate"] == pytest.approx(22400 / 56000)   # 0.40
    assert m1["ctr"] == pytest.approx(4200 / 140000)         # 0.03
    assert m1["cpc"] == pytest.approx(1400.0 / 4200)
    assert m1["cpm"] == pytest.approx((1400.0 / 140000) * 1000.0)  # 10.0
    assert m1["cpa"] == pytest.approx(1400.0 / 49)
    assert m1["roas"] == pytest.approx(4900.0 / 1400.0)      # 3.5
    assert m1["aov"] == pytest.approx(4900.0 / 49)           # 100.0
    # Spend share: 1400 / (1400 + 700) = 2/3
    assert m1["spend_share"] == pytest.approx(1400.0 / 2100.0)

    # Fatigue: first 7d CTR 0.04 -> last 7d CTR 0.02 => 50% decay!
    assert m1["first_7d_ctr"] == pytest.approx(0.04)
    assert m1["last_7d_ctr"] == pytest.approx(0.02)
    assert m1["ctr_decay_pct"] == pytest.approx(0.50)
    # Hook: 0.50 -> 0.30 => 40% decay!
    assert m1["hook_decay_pct"] == pytest.approx(0.40)
    assert m1["fatigue_status"] == "fatigued"

    # TikTok ad t1 should be healthy (0% decay) and map video_watched_2s -> hook_rate, video_watched_6s -> hold_rate
    t1 = db.query_one("SELECT * FROM analytics.creative_kpis WHERE creative_key = 'tiktok:t1'")
    assert t1 is not None
    assert t1["hook_rate"] == pytest.approx(2000 / 5000)  # 0.40
    assert t1["hold_rate"] == pytest.approx(800 / 2000)   # 0.40
    assert t1["ctr_decay_pct"] == pytest.approx(0.0)
    assert t1["fatigue_status"] == "healthy"

    # Verify angle_kpis, fatigue_curve, platform_kpis materialized cleanly
    angles = db.query("SELECT * FROM analytics.angle_kpis ORDER BY spend DESC")
    assert len(angles) == 2
    assert angles[0]["angle"] == "AngleA"

    curve = db.query("SELECT * FROM analytics.fatigue_curve")
    assert len(curve) == 14

    platforms = db.query("SELECT * FROM analytics.platform_kpis")
    assert {p["platform"] for p in platforms} == {"meta", "tiktok"}


def test_demo_seeder_deterministic(tmp_path: Path):
    db1 = Database(db_path=tmp_path / "seed1.duckdb")
    db2 = Database(db_path=tmp_path / "seed2.duckdb")
    ref = date(2026, 12, 12)

    s1 = seed_demo_data(db1, reference_date=ref)
    s2 = seed_demo_data(db2, reference_date=ref)
    assert s1 == s2
    assert s1["meta_ads"] == 17
    assert s1["tiktok_ads"] == 11
    assert s1["models_executed"] == 7

    k1 = db1.query("SELECT creative_key, spend, roas, fatigue_status FROM analytics.creative_kpis ORDER BY creative_key")
    k2 = db2.query("SELECT creative_key, spend, roas, fatigue_status FROM analytics.creative_kpis ORDER BY creative_key")
    assert k1 == k2

    # Confirm we have healthy, watch, fatigued, and insufficient_data buckets represented
    statuses = {row["fatigue_status"] for row in k1}
    assert {"healthy", "watch", "fatigued", "insufficient_data"}.issubset(statuses)


def test_connector_normalizers_and_env_safety_guards(monkeypatch: pytest.MonkeyPatch, tmp_path: Path):
    # Normalize real-shaped Meta Graph API payload
    meta_insight = normalize_meta_insight_row(
        {
            "ad_id": "999",
            "date_start": "2026-11-01",
            "spend": "125.50",
            "impressions": "5000",
            "clicks": "120",
            "actions": [
                {"action_type": "video_view", "value": "1950"},
                {"action_type": "omni_purchase", "value": "4"},
            ],
            "action_values": [{"action_type": "omni_purchase", "value": "410.00"}],
            "video_play_actions": [{"action_type": "video_view", "value": "2600"}],
            "video_thruplay_watched_actions": [{"action_type": "video_view", "value": "680"}],
            "video_p25_watched_actions": [{"action_type": "video_view", "value": "1500"}],
            "video_p50_watched_actions": [{"action_type": "video_view", "value": "1000"}],
            "video_p75_watched_actions": [{"action_type": "video_view", "value": "600"}],
            "video_p100_watched_actions": [{"action_type": "video_view", "value": "300"}],
        }
    )
    assert meta_insight["purchases"] == 4
    assert meta_insight["purchase_value"] == 410.0
    assert meta_insight["video_3s_views"] == 1950
    assert meta_insight["video_thruplays"] == 680

    meta_ad = normalize_meta_ad_row(
        {
            "id": "999",
            "name": "Angle|Hook|UGC|Maya|/lp|V1",
            "status": "ACTIVE",
            "creative": {"id": "c1", "video_id": "v1", "thumbnail_url": "https://example.com/t.jpg"},
        }
    )
    assert meta_ad["media_type"] == "video"

    # Normalize real-shaped TikTok Business API payload
    tt_insight = normalize_tiktok_insight_row(
        {
            "dimensions": {"ad_id": "777", "stat_time_day": "2026-11-01 00:00:00"},
            "metrics": {
                "spend": "80.00",
                "impressions": "6000",
                "clicks": "140",
                "complete_payment": "3",
                "complete_payment_roas": "3.5",
                "video_play_actions": "4000",
                "video_watched_2s": "2500",
                "video_watched_6s": "900",
                "video_views_p25": "1800",
                "video_views_p50": "1100",
                "video_views_p75": "650",
                "video_views_p100": "310",
            },
        }
    )
    assert tt_insight["date"] == "2026-11-01"
    assert tt_insight["conversions"] == 3
    assert tt_insight["conversion_value"] == 280.0
    assert tt_insight["video_watched_2s"] == 2500
    assert tt_insight["video_watched_6s"] == 900

    tt_ad = normalize_tiktok_ad_row({"ad_id": "777", "ad_name": "Angle|Hook|UGC|Chloe", "video_id": "vid7"})
    assert tt_ad["media_type"] == "video"

    # Safety guard: connectors MUST raise ConnectorNotConfiguredError when keys are missing
    for env_key in ("META_ACCESS_TOKEN", "META_AD_ACCOUNT_ID", "TIKTOK_ACCESS_TOKEN", "TIKTOK_ADVERTISER_ID"):
        monkeypatch.delenv(env_key, raising=False)
    monkeypatch.setattr("app.config.ENV_FILE_PATH", tmp_path / "nonexistent.env")

    db = Database(db_path=tmp_path / "guard.duckdb")
    with pytest.raises(ConnectorNotConfiguredError):
        run_meta_pipeline(db=db)
    with pytest.raises(ConnectorNotConfiguredError):
        run_tiktok_pipeline(db=db)
