"""End-to-end API tests covering health, seeded analytics endpoints, tagging, CSV export, and settings."""

from __future__ import annotations

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.main import create_app


@pytest.fixture()
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    """Spin up a TestClient backed by an isolated DuckDB & isolated .env file."""
    test_env = tmp_path / ".env"
    monkeypatch.setattr("app.config.ENV_FILE_PATH", test_env)
    for env_key in (
        "META_ACCESS_TOKEN",
        "META_AD_ACCOUNT_ID",
        "TIKTOK_ACCESS_TOKEN",
        "TIKTOK_ADVERTISER_ID",
        "SLACK_WEBHOOK_URL",
    ):
        monkeypatch.delenv(env_key, raising=False)

    app = create_app(db_path=tmp_path / "test_api.duckdb")
    with TestClient(app) as tc:
        yield tc


def test_health_and_demo_auto_seed(client: TestClient):
    resp = client.get("/api/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert body["mode"] == "demo"
    assert body["creatives_count"] == 28
    assert body["integrations"]["meta"] is False
    assert body["integrations"]["tiktok"] is False


def test_overview_and_creatives_leaderboard(client: TestClient):
    ov = client.get("/api/overview").json()
    assert ov["mode"] == "demo"
    assert ov["summary"]["total_spend"] > 100_000
    assert ov["summary"]["roas"] > 1.5
    assert ov["summary"]["hook_rate"] > 0.25
    assert len(ov["daily_trend"]) == 90

    # Filter by platform
    meta_only = client.get("/api/creatives?platform=meta&sort_by=roas&sort_dir=desc").json()
    assert meta_only["count"] == 17
    assert all(c["platform"] == "meta" for c in meta_only["creatives"])
    # Check descending ROAS order
    roas_vals = [c["roas"] for c in meta_only["creatives"] if c["roas"] is not None]
    assert roas_vals == sorted(roas_vals, reverse=True)

    # Creative detail endpoint
    first_key = meta_only["creatives"][0]["creative_key"]
    detail = client.get(f"/api/creatives/{first_key}").json()
    assert detail["creative"]["creative_key"] == first_key
    assert len(detail["daily"]) > 0


def test_creative_tag_edit_persists_and_updates_breakdown(client: TestClient):
    creatives = client.get("/api/creatives").json()["creatives"]
    target_key = creatives[0]["creative_key"]

    patch_resp = client.patch(
        f"/api/creatives/{target_key}/tags",
        json={
            "angle": "Custom VIP Angle",
            "hook_type": "Contrarian Take",
            "format": "UGC",
            "creator": "Jordan V.",
            "landing_page": "/pages/vip-bundle",
            "notes": "Top Q4 performer",
        },
    )
    assert patch_resp.status_code == 200
    updated = patch_resp.json()["creative"]
    assert updated["angle"] == "Custom VIP Angle"
    assert updated["is_manual_override"] is True
    assert updated["notes"] == "Top Q4 performer"

    # Confirm angle breakdown now contains the updated custom angle
    breakdown = client.get("/api/breakdown?dimension=angle").json()
    angle_names = {row["group_name"] for row in breakdown["rows"]}
    assert "Custom VIP Angle" in angle_names


def test_reports_fatigue_platforms_and_compare(client: TestClient):
    # Breakdown by hook_type & format
    for dim in ("angle", "hook_type", "format", "creator", "landing_page"):
        r = client.get(f"/api/breakdown?dimension={dim}")
        assert r.status_code == 200
        assert r.json()["count"] > 0

    # Fatigue alerts & curve
    fatigue = client.get("/api/fatigue").json()
    assert fatigue["counts"]["fatigued"] >= 5
    assert len(fatigue["alerts"]) >= 5
    assert len(fatigue["fatigue_curve"]) >= 30

    # Platform split Meta vs TikTok
    plat = client.get("/api/platforms").json()
    assert {p["group_name"] for p in plat["platforms"]} == {"meta", "tiktok"}
    assert len(plat["daily_comparison"]) == 90
    assert len(plat["format_matrix"]) >= 4

    # Compare up to 4 creatives
    creatives = client.get("/api/creatives").json()["creatives"]
    ids = ",".join(c["creative_key"] for c in creatives[:4])
    cmp_resp = client.get(f"/api/compare?ids={ids}")
    assert cmp_resp.status_code == 200
    cmp_data = cmp_resp.json()
    assert len(cmp_data["creatives"]) == 4
    assert len(cmp_data["daily_series"]) > 0
    assert len(cmp_data["retention_comparison"]) == 6


def test_csv_exports_on_all_tables(client: TestClient):
    creatives = client.get("/api/creatives").json()["creatives"]
    ids = ",".join(c["creative_key"] for c in creatives[:2])

    endpoints = [
        "/api/creatives/export.csv",
        "/api/breakdown/export.csv?dimension=angle",
        "/api/fatigue/export.csv",
        "/api/platforms/export.csv",
        f"/api/compare/export.csv?ids={ids}",
    ]
    for url in endpoints:
        resp = client.get(url)
        assert resp.status_code == 200, f"Failed CSV export: {url}"
        assert "text/csv" in resp.headers["content-type"]
        lines = [line for line in resp.text.splitlines() if line.strip()]
        assert len(lines) >= 2, f"Expected header + data rows for {url}"


def test_settings_masking_and_sync_guard(client: TestClient):
    # Sync fails cleanly with 400 when unconfigured
    sync_resp = client.post("/api/sync")
    assert sync_resp.status_code == 400

    # Save a dummy token to isolated .env and confirm it is masked on read
    save_resp = client.post(
        "/api/settings",
        json={
            "META_ACCESS_TOKEN": "EAAG_SUPER_SECRET_TOKEN_987654",
            "META_AD_ACCOUNT_ID": "act_123456789",
        },
    )
    assert save_resp.status_code == 200
    meta_integ = next(i for i in save_resp.json()["integrations"] if i["id"] == "meta")
    assert meta_integ["configured"] is True
    assert "SUPER_SECRET" not in str(meta_integ["fields"]["META_ACCESS_TOKEN"])
    assert "••••" in str(meta_integ["fields"]["META_ACCESS_TOKEN"])
    assert meta_integ["fields"]["META_AD_ACCOUNT_ID"] == "act_123456789"


def test_invalid_query_params_return_clean_4xx_never_500(client: TestClient):
    creatives = client.get("/api/creatives").json()["creatives"]
    key = creatives[0]["creative_key"]

    bad_urls = [
        "/api/overview?start_date=not-a-date",
        "/api/overview?end_date=2026-99-99",
        "/api/overview?start_date=2026-12-10&end_date=2026-12-01",
        "/api/overview?platform=invalid",
        "/api/creatives?start_date=bad-date",
        "/api/creatives?sort_by=DROP_TABLE",
        "/api/creatives?sort_dir=sideways",
        "/api/creatives?fatigue_status=broken",
        "/api/creatives/export.csv?start_date=bad-date",
        f"/api/creatives/{key}?start_date=bad-date",
        "/api/breakdown?dimension=invalid_dim",
        "/api/breakdown?dimension=angle&start_date=bad",
        "/api/breakdown/export.csv?dimension=../../evil",
        "/api/fatigue?start_date=bad",
        "/api/platforms?start_date=bad",
        f"/api/compare?ids={key}&start_date=bad",
        "/api/compare?ids=",
        "/api/compare/export.csv?ids=",
    ]
    for url in bad_urls:
        resp = client.get(url)
        assert 400 <= resp.status_code < 500, f"Expected 4xx for {url}, got {resp.status_code}: {resp.text}"
        assert "detail" in resp.json()


def test_invalid_mutations_and_short_secret_roundtrip(client: TestClient):
    # Invalid regex & out-of-range settings rejected cleanly
    assert client.post("/api/taxonomy/parse-preview", json={"pattern": ""}).status_code == 400
    assert client.post("/api/taxonomy/auto-tag", json={"pattern": ""}).status_code == 400
    assert client.post("/api/settings", json={"AD_NAME_REGEX": "[bad(regex"}).status_code == 422
    assert client.post("/api/settings", json={"META_LOOKBACK_DAYS": -5}).status_code == 422
    assert client.post("/api/settings", json={"ALERT_MIN_SPEND": -10}).status_code == 422
    assert client.post("/api/settings", json={"DATABASE_URL": "invalid://foo"}).status_code == 422
    assert client.post("/api/settings", json={"META_AD_ACCOUNT_ID": "act_1\nINJECTED=1"}).status_code == 400
    assert client.post("/api/sync?lookback_days=-1").status_code == 422

    # Demo reset still works cleanly after rejected invalid settings
    reset_resp = client.post("/api/demo/reset")
    assert reset_resp.status_code == 200
    assert reset_resp.json()["status"] == "ok"

    # Short secret masking round-trip must not overwrite the real secret with bullets
    r1 = client.post("/api/settings", json={"META_ACCESS_TOKEN": "abc", "META_AD_ACCOUNT_ID": "act_1"})
    assert r1.status_code == 200
    masked = next(i for i in r1.json()["integrations"] if i["id"] == "meta")["fields"]["META_ACCESS_TOKEN"]
    assert "•" in str(masked)
    assert "abc" not in str(masked)

    # Round-trip the masked value while updating another field
    r2 = client.post("/api/settings", json={"META_ACCESS_TOKEN": masked, "ALERT_MIN_SPEND": 750})
    assert r2.status_code == 200
    from app.config import get_settings

    assert get_settings().meta_access_token == "abc"
    assert get_settings().alert_min_spend == 750.0


def test_open_creative_analytics_branding_and_csv_headers(client: TestClient):
    assert client.app.title == "Open Creative Analytics API"
    resp = client.get("/api/creatives/export.csv")
    assert resp.status_code == 200
    assert 'filename="open-creative-analytics-creatives.csv"' in resp.headers.get("content-disposition", "")

