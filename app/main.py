"""FastAPI application for Open Creative Analytics."""

from __future__ import annotations

import re
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, field_validator

from app.alerts import find_winner_and_fatigue_alerts
from app.analytics import (
    FilterParams,
    get_breakdown,
    get_compare,
    get_creative_detail,
    get_creatives,
    get_date_bounds,
    get_fatigue_report,
    get_overview,
    get_platform_split,
    get_taxonomy_options,
    rows_to_csv,
    update_creative_tags,
    validate_dimension,
)
from app.config import PROJECT_ROOT, get_settings, mask_secret, save_env_updates
from app.db import Database, get_db
from app.models_runner import run_sql_models
from app.parser import auto_tag_creatives, preview_parse
from app.seed import seed_demo_data
from pipelines.meta import ConnectorNotConfiguredError
from pipelines.sync import run_live_sync

WEB_DIST_DIR = PROJECT_ROOT / "web" / "dist"


class TagUpdateRequest(BaseModel):
    angle: str | None = None
    hook_type: str | None = None
    format: str | None = None
    creator: str | None = None
    landing_page: str | None = None
    notes: str | None = None


class RegexPreviewRequest(BaseModel):
    pattern: str
    sample_names: list[str] | None = None


class AutoTagRequest(BaseModel):
    pattern: str | None = None
    overwrite_manual: bool = False


class SettingsUpdateRequest(BaseModel):
    META_ACCESS_TOKEN: str | None = None
    META_AD_ACCOUNT_ID: str | None = None
    META_API_VERSION: str | None = None
    META_LOOKBACK_DAYS: int | None = Field(default=None, ge=1, le=365)
    TIKTOK_ACCESS_TOKEN: str | None = None
    TIKTOK_ADVERTISER_ID: str | None = None
    TIKTOK_API_VERSION: str | None = None
    TIKTOK_LOOKBACK_DAYS: int | None = Field(default=None, ge=1, le=365)
    AD_NAME_REGEX: str | None = None
    SLACK_WEBHOOK_URL: str | None = None
    ALERT_MIN_SPEND: float | None = Field(default=None, ge=0)
    DATABASE_URL: str | None = None

    @field_validator("AD_NAME_REGEX")
    @classmethod
    def validate_ad_name_regex(cls, value: str | None) -> str | None:
        if value is None:
            return value
        stripped = value.strip()
        if not stripped:
            raise ValueError("AD_NAME_REGEX cannot be empty")
        try:
            re.compile(stripped)
        except re.error as exc:
            raise ValueError(f"Invalid AD_NAME_REGEX: {exc}") from exc
        return stripped

    @field_validator("DATABASE_URL")
    @classmethod
    def validate_database_url(cls, value: str | None) -> str | None:
        if value is None:
            return value
        stripped = value.strip()
        if not stripped:
            raise ValueError("DATABASE_URL cannot be empty")
        if not stripped.startswith(("duckdb:///", "postgresql://", "postgres://")):
            raise ValueError("DATABASE_URL must start with duckdb:/// or postgresql://")
        return stripped


def ensure_initialized(db: Database | None = None) -> Database:
    """Initialize DuckDB schema, auto-load demo seed if DB is empty and no live keys set."""
    target_db = db or get_db()
    target_db.init_schema()
    settings = get_settings()

    count_row = target_db.query_one(
        "SELECT (SELECT COUNT(*) FROM raw.meta_insights) + (SELECT COUNT(*) FROM raw.tiktok_insights) AS cnt"
    )
    total_rows = int(count_row["cnt"]) if count_row else 0

    if total_rows == 0 and not settings.any_live_configured:
        seed_demo_data(target_db)
    else:
        # Ensure analytics tables exist even if raw data was populated externally
        table_check = target_db.query_one(
            """
            SELECT COUNT(*) AS cnt
            FROM information_schema.tables
            WHERE table_schema = 'analytics' AND table_name = 'creative_kpis'
            """
        )
        if not table_check or int(table_check["cnt"]) == 0:
            run_sql_models(target_db)
    return target_db


def create_app(db_path: Path | None = None) -> FastAPI:
    def _db() -> Database:
        return get_db(db_path=db_path)

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        ensure_initialized(_db())
        yield

    app = FastAPI(
        title="Open Creative Analytics API",
        version="1.0.0",
        lifespan=lifespan,
    )

    @app.exception_handler(ValueError)
    async def value_error_handler(_request: Request, exc: ValueError) -> JSONResponse:
        return JSONResponse(status_code=400, content={"detail": str(exc)})

    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    def _current_mode(db: Database) -> str:
        settings = get_settings()
        db_mode = db.get_meta("data_mode")
        if db_mode == "live" and settings.any_live_configured:
            return "live"
        return "demo"

    # ---- Health ----

    @app.get("/api/health")
    def health() -> dict[str, Any]:
        db = _db()
        settings = get_settings()
        bounds = get_date_bounds(db)
        creatives_row = db.query_one("SELECT COUNT(*) AS cnt FROM analytics.creative_kpis")
        return {
            "status": "ok",
            "mode": _current_mode(db),
            "brand_name": db.get_meta("brand_name", "Aurelle Jewelry"),
            "last_synced_at": db.get_meta("last_synced_at"),
            "creatives_count": int(creatives_row["cnt"]) if creatives_row else 0,
            "date_bounds": bounds,
            "integrations": {
                "meta": settings.meta_configured,
                "tiktok": settings.tiktok_configured,
                "slack": settings.slack_configured,
            },
        }

    # ---- Overview ----

    @app.get("/api/overview")
    def overview(
        start_date: str | None = None,
        end_date: str | None = None,
        platform: str | None = None,
        angle: str | None = None,
        hook_type: str | None = None,
        format: str | None = None,
        creator: str | None = None,
        landing_page: str | None = None,
        status: str | None = None,
    ) -> dict[str, Any]:
        db = _db()
        filters = FilterParams(
            start_date=start_date,
            end_date=end_date,
            platform=platform,
            angle=angle,
            hook_type=hook_type,
            format=format,
            creator=creator,
            landing_page=landing_page,
            status=status,
        )
        data = get_overview(db, filters)
        data["mode"] = _current_mode(db)
        return data

    # ---- Creatives Leaderboard & Detail ----

    CREATIVE_CSV_COLS = [
        ("creative_key", "Creative Key"),
        ("platform", "Platform"),
        ("ad_id", "Ad ID"),
        ("ad_name", "Ad Name"),
        ("status", "Status"),
        ("angle", "Angle"),
        ("hook_type", "Hook Type"),
        ("format", "Format"),
        ("creator", "Creator"),
        ("landing_page", "Landing Page"),
        ("spend", "Spend"),
        ("spend_share", "Spend Share"),
        ("purchase_value", "Revenue"),
        ("purchases", "Purchases"),
        ("roas", "ROAS"),
        ("cpa", "CPA"),
        ("aov", "AOV"),
        ("impressions", "Impressions"),
        ("clicks", "Clicks"),
        ("ctr", "CTR"),
        ("cpc", "CPC"),
        ("cpm", "CPM"),
        ("hook_rate", "Hook Rate (3s/2s)"),
        ("hold_rate", "Hold Rate (ThruPlay/6s)"),
        ("video_p25_rate", "Video p25 Rate"),
        ("video_p50_rate", "Video p50 Rate"),
        ("video_p75_rate", "Video p75 Rate"),
        ("video_p100_rate", "Video p100 Rate"),
        ("ctr_decay_pct", "CTR Decay (7d vs 7d)"),
        ("hook_decay_pct", "Hook Decay (7d vs 7d)"),
        ("fatigue_status", "Fatigue Status"),
        ("recommendation", "Recommendation"),
    ]

    @app.get("/api/creatives")
    def list_creatives(
        start_date: str | None = None,
        end_date: str | None = None,
        platform: str | None = None,
        angle: str | None = None,
        hook_type: str | None = None,
        format: str | None = None,
        creator: str | None = None,
        landing_page: str | None = None,
        status: str | None = None,
        fatigue_status: str | None = None,
        search: str | None = None,
        sort_by: str = "spend",
        sort_dir: str = "desc",
    ) -> dict[str, Any]:
        db = _db()
        filters = FilterParams(
            start_date=start_date,
            end_date=end_date,
            platform=platform,
            angle=angle,
            hook_type=hook_type,
            format=format,
            creator=creator,
            landing_page=landing_page,
            status=status,
            fatigue_status=fatigue_status,
            search=search,
        )
        rows = get_creatives(db, filters, sort_by=sort_by, sort_dir=sort_dir)
        return {"creatives": rows, "count": len(rows), "mode": _current_mode(db)}

    @app.get("/api/creatives/export.csv")
    def export_creatives_csv(
        start_date: str | None = None,
        end_date: str | None = None,
        platform: str | None = None,
        angle: str | None = None,
        hook_type: str | None = None,
        format: str | None = None,
        creator: str | None = None,
        landing_page: str | None = None,
        status: str | None = None,
        fatigue_status: str | None = None,
        search: str | None = None,
        sort_by: str = "spend",
        sort_dir: str = "desc",
    ) -> Response:
        db = _db()
        filters = FilterParams(
            start_date=start_date,
            end_date=end_date,
            platform=platform,
            angle=angle,
            hook_type=hook_type,
            format=format,
            creator=creator,
            landing_page=landing_page,
            status=status,
            fatigue_status=fatigue_status,
            search=search,
        )
        rows = get_creatives(db, filters, sort_by=sort_by, sort_dir=sort_dir)
        csv_body = rows_to_csv(rows, CREATIVE_CSV_COLS)
        return Response(
            content=csv_body,
            media_type="text/csv; charset=utf-8",
            headers={"Content-Disposition": 'attachment; filename="open-creative-analytics-creatives.csv"'},
        )

    @app.get("/api/creatives/{creative_key:path}/tags")
    def get_creative_tags(creative_key: str) -> dict[str, Any]:
        db = _db()
        row = db.query_one("SELECT * FROM creative_tags WHERE creative_key = ?", [creative_key])
        if not row:
            raise HTTPException(status_code=404, detail="Creative tags not found")
        return row

    @app.patch("/api/creatives/{creative_key:path}/tags")
    def patch_creative_tags(creative_key: str, payload: TagUpdateRequest) -> dict[str, Any]:
        db = _db()
        updated = update_creative_tags(
            db,
            creative_key=creative_key,
            angle=payload.angle,
            hook_type=payload.hook_type,
            format=payload.format,
            creator=payload.creator,
            landing_page=payload.landing_page,
            notes=payload.notes,
        )
        if not updated:
            raise HTTPException(status_code=404, detail="Creative not found")
        return {"status": "updated", "creative": updated}

    @app.get("/api/creatives/{creative_key:path}")
    def creative_detail(
        creative_key: str,
        start_date: str | None = None,
        end_date: str | None = None,
    ) -> dict[str, Any]:
        db = _db()
        detail = get_creative_detail(db, creative_key, start_date=start_date, end_date=end_date)
        if not detail:
            raise HTTPException(status_code=404, detail="Creative not found")
        return detail

    # ---- Breakdown (Angle / Hook Type / Format / Creator / Landing Page) ----

    BREAKDOWN_CSV_COLS = [
        ("group_name", "Group"),
        ("creative_count", "Creatives"),
        ("spend", "Spend"),
        ("spend_share", "Spend Share"),
        ("purchase_value", "Revenue"),
        ("purchases", "Purchases"),
        ("roas", "ROAS"),
        ("cpa", "CPA"),
        ("aov", "AOV"),
        ("hook_rate", "Hook Rate"),
        ("hold_rate", "Hold Rate"),
        ("ctr", "CTR"),
        ("cpc", "CPC"),
        ("cpm", "CPM"),
    ]

    @app.get("/api/breakdown")
    def breakdown(
        dimension: str = Query("angle"),
        start_date: str | None = None,
        end_date: str | None = None,
        platform: str | None = None,
        angle: str | None = None,
        hook_type: str | None = None,
        format: str | None = None,
        creator: str | None = None,
    ) -> dict[str, Any]:
        db = _db()
        filters = FilterParams(
            start_date=start_date,
            end_date=end_date,
            platform=platform,
            angle=angle,
            hook_type=hook_type,
            format=format,
            creator=creator,
        )
        dim = validate_dimension(dimension)
        rows = get_breakdown(db, dim, filters)
        return {"dimension": dim, "rows": rows, "count": len(rows)}

    @app.get("/api/breakdown/export.csv")
    def export_breakdown_csv(
        dimension: str = Query("angle"),
        start_date: str | None = None,
        end_date: str | None = None,
        platform: str | None = None,
        angle: str | None = None,
        hook_type: str | None = None,
        format: str | None = None,
        creator: str | None = None,
    ) -> Response:
        db = _db()
        filters = FilterParams(
            start_date=start_date,
            end_date=end_date,
            platform=platform,
            angle=angle,
            hook_type=hook_type,
            format=format,
            creator=creator,
        )
        dim = validate_dimension(dimension)
        rows = get_breakdown(db, dim, filters)
        csv_body = rows_to_csv(rows, BREAKDOWN_CSV_COLS)
        return Response(
            content=csv_body,
            media_type="text/csv; charset=utf-8",
            headers={"Content-Disposition": f'attachment; filename="open-creative-analytics-breakdown-{dim}.csv"'},
        )

    # ---- Fatigue Alerts & Curve ----

    FATIGUE_CSV_COLS = [
        ("creative_key", "Creative Key"),
        ("platform", "Platform"),
        ("ad_name", "Ad Name"),
        ("angle", "Angle"),
        ("format", "Format"),
        ("fatigue_status", "Fatigue Status"),
        ("active_days", "Active Days"),
        ("spend", "Spend"),
        ("roas", "ROAS"),
        ("cpa", "CPA"),
        ("first_7d_ctr", "First 7D CTR"),
        ("last_7d_ctr", "Last 7D CTR"),
        ("ctr_decay_pct", "CTR Decay %"),
        ("first_7d_hook_rate", "First 7D Hook"),
        ("last_7d_hook_rate", "Last 7D Hook"),
        ("hook_decay_pct", "Hook Decay %"),
        ("first_7d_cpa", "First 7D CPA"),
        ("last_7d_cpa", "Last 7D CPA"),
        ("cpa_change_pct", "CPA Drift %"),
        ("recommendation", "Recommendation"),
    ]

    @app.get("/api/fatigue")
    def fatigue_report(
        start_date: str | None = None,
        end_date: str | None = None,
        platform: str | None = None,
        angle: str | None = None,
        format: str | None = None,
        include_all: bool = False,
    ) -> dict[str, Any]:
        db = _db()
        filters = FilterParams(
            start_date=start_date,
            end_date=end_date,
            platform=platform,
            angle=angle,
            format=format,
        )
        return get_fatigue_report(db, filters, include_all=include_all)

    @app.get("/api/fatigue/export.csv")
    def export_fatigue_csv(
        start_date: str | None = None,
        end_date: str | None = None,
        platform: str | None = None,
        angle: str | None = None,
        format: str | None = None,
        include_all: bool = False,
    ) -> Response:
        db = _db()
        filters = FilterParams(
            start_date=start_date,
            end_date=end_date,
            platform=platform,
            angle=angle,
            format=format,
        )
        report = get_fatigue_report(db, filters, include_all=include_all)
        csv_body = rows_to_csv(report["alerts"], FATIGUE_CSV_COLS)
        return Response(
            content=csv_body,
            media_type="text/csv; charset=utf-8",
            headers={"Content-Disposition": 'attachment; filename="open-creative-analytics-fatigue-alerts.csv"'},
        )

    # ---- Platform Split (Meta vs TikTok) ----

    @app.get("/api/platforms")
    def platforms_split(
        start_date: str | None = None,
        end_date: str | None = None,
        angle: str | None = None,
        format: str | None = None,
    ) -> dict[str, Any]:
        db = _db()
        filters = FilterParams(start_date=start_date, end_date=end_date, angle=angle, format=format)
        return get_platform_split(db, filters)

    @app.get("/api/platforms/export.csv")
    def export_platforms_csv(
        start_date: str | None = None,
        end_date: str | None = None,
        angle: str | None = None,
        format: str | None = None,
    ) -> Response:
        db = _db()
        filters = FilterParams(start_date=start_date, end_date=end_date, angle=angle, format=format)
        data = get_platform_split(db, filters)
        cols = [
            ("platform", "Platform"),
            ("format", "Format"),
            ("creative_count", "Creatives"),
            ("spend", "Spend"),
            ("purchase_value", "Revenue"),
            ("purchases", "Purchases"),
            ("roas", "ROAS"),
            ("cpa", "CPA"),
            ("hook_rate", "Hook Rate"),
            ("hold_rate", "Hold Rate"),
            ("ctr", "CTR"),
        ]
        csv_body = rows_to_csv(data["format_matrix"], cols)
        return Response(
            content=csv_body,
            media_type="text/csv; charset=utf-8",
            headers={"Content-Disposition": 'attachment; filename="open-creative-analytics-platform-split.csv"'},
        )

    # ---- Compare up to 4 Creatives ----

    @app.get("/api/compare")
    def compare_creatives(
        ids: str = Query(..., description="Comma-separated creative_keys (up to 4)"),
        start_date: str | None = None,
        end_date: str | None = None,
    ) -> dict[str, Any]:
        db = _db()
        keys = [k.strip() for k in ids.split(",") if k.strip()][:4]
        if not keys:
            raise HTTPException(status_code=400, detail="At least one creative_key is required in ids")
        return get_compare(db, keys, start_date=start_date, end_date=end_date)

    @app.get("/api/compare/export.csv")
    def export_compare_csv(
        ids: str = Query(...),
        start_date: str | None = None,
        end_date: str | None = None,
    ) -> Response:
        db = _db()
        keys = [k.strip() for k in ids.split(",") if k.strip()][:4]
        if not keys:
            raise HTTPException(status_code=400, detail="At least one creative_key is required in ids")
        data = get_compare(db, keys, start_date=start_date, end_date=end_date)
        csv_body = rows_to_csv(data["creatives"], CREATIVE_CSV_COLS)
        return Response(
            content=csv_body,
            media_type="text/csv; charset=utf-8",
            headers={"Content-Disposition": 'attachment; filename="open-creative-analytics-compare.csv"'},
        )

    # ---- Taxonomy Options & Naming Convention Auto-Tagger ----

    @app.get("/api/taxonomy/options")
    def taxonomy_options() -> dict[str, Any]:
        db = _db()
        opts = get_taxonomy_options(db)
        opts["ad_name_regex"] = get_settings().ad_name_regex
        return opts

    @app.post("/api/taxonomy/parse-preview")
    def taxonomy_parse_preview(payload: RegexPreviewRequest) -> dict[str, Any]:
        db = _db()
        pattern = payload.pattern.strip()
        if not pattern:
            raise HTTPException(status_code=400, detail="Regex pattern cannot be empty")
        names = payload.sample_names
        if not names:
            rows = db.query("SELECT DISTINCT ad_name FROM analytics.creative_kpis ORDER BY ad_name ASC LIMIT 10")
            names = [r["ad_name"] for r in rows]
        try:
            previews = preview_parse(names, pattern=pattern)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        return {"pattern": pattern, "previews": previews}

    @app.post("/api/taxonomy/auto-tag")
    def taxonomy_auto_tag(payload: AutoTagRequest) -> dict[str, Any]:
        db = _db()
        if payload.pattern is not None:
            pattern = payload.pattern.strip()
            if not pattern:
                raise HTTPException(status_code=400, detail="Regex pattern cannot be empty")
            try:
                preview_parse(["test"], pattern=pattern)
            except ValueError as exc:
                raise HTTPException(status_code=400, detail=str(exc)) from exc
            save_env_updates({"AD_NAME_REGEX": pattern})
            effective_pattern = pattern
        else:
            effective_pattern = get_settings().ad_name_regex

        summary = auto_tag_creatives(
            db,
            pattern=effective_pattern,
            overwrite_manual=payload.overwrite_manual,
        )
        run_sql_models(db)
        return {"status": "ok", **summary}

    # ---- Alerts preview ----

    @app.get("/api/alerts")
    def get_alerts() -> dict[str, Any]:
        db = _db()
        return find_winner_and_fatigue_alerts(db)

    # ---- Settings & Integrations ----

    @app.get("/api/settings")
    def read_settings() -> dict[str, Any]:
        db = _db()
        s = get_settings()
        return {
            "mode": _current_mode(db),
            "last_synced_at": db.get_meta("last_synced_at"),
            "integrations": [
                {
                    "id": "meta",
                    "name": "Meta Marketing API",
                    "configured": s.meta_configured,
                    "fields": {
                        "META_ACCESS_TOKEN": mask_secret(s.meta_access_token),
                        "META_AD_ACCOUNT_ID": s.meta_ad_account_id,
                        "META_API_VERSION": s.meta_api_version,
                        "META_LOOKBACK_DAYS": s.meta_lookback_days,
                    },
                    "guide": [
                        "Open Meta Business Settings → Users → System Users and create a System User.",
                        "Assign your Ad Account with Analyze / Read performance permissions.",
                        "Generate a non-expiring token with `ads_read` scope (personal tokens expire).",
                        "Copy your Ad Account ID from Ads Manager (format: act_1234567890).",
                    ],
                },
                {
                    "id": "tiktok",
                    "name": "TikTok Business API",
                    "configured": s.tiktok_configured,
                    "fields": {
                        "TIKTOK_ACCESS_TOKEN": mask_secret(s.tiktok_access_token),
                        "TIKTOK_ADVERTISER_ID": s.tiktok_advertiser_id,
                        "TIKTOK_API_VERSION": s.tiktok_api_version,
                        "TIKTOK_LOOKBACK_DAYS": s.tiktok_lookback_days,
                    },
                    "guide": [
                        "Create a developer app at https://business-api.tiktok.com/portal/.",
                        "Request `Reporting` and `Ad Management (Read)` scopes (approval typically takes 1–3 days).",
                        "Complete OAuth authorization for your Advertiser Account to obtain an Access Token.",
                        "Copy your numeric Advertiser ID from TikTok Ads Manager.",
                    ],
                },
                {
                    "id": "slack",
                    "name": "Slack Winner & Fatigue Alerts (Optional)",
                    "configured": s.slack_configured,
                    "fields": {
                        "SLACK_WEBHOOK_URL": mask_secret(s.slack_webhook_url),
                        "ALERT_MIN_SPEND": s.alert_min_spend,
                    },
                    "guide": [
                        "Create an Incoming Webhook in your Slack workspace app settings.",
                        "Choose a #creative-alerts channel and paste the webhook URL.",
                        "Set ALERT_MIN_SPEND to avoid noisy alerts on low-spend tests.",
                    ],
                },
            ],
            "database_url": s.database_url,
            "ad_name_regex": s.ad_name_regex,
        }

    @app.post("/api/settings")
    def update_settings(payload: SettingsUpdateRequest) -> dict[str, Any]:
        updates = payload.model_dump(exclude_none=True)
        save_env_updates(updates)
        return read_settings()

    @app.post("/api/sync")
    def trigger_sync(lookback_days: int | None = Query(default=None, ge=1, le=365)) -> dict[str, Any]:
        db = _db()
        try:
            result = run_live_sync(db=db, lookback_days=lookback_days)
        except ConnectorNotConfiguredError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        except Exception as exc:
            raise HTTPException(status_code=502, detail=f"Live sync failed: {exc}") from exc
        return result

    @app.post("/api/demo/reset")
    def reset_demo() -> dict[str, Any]:
        db = _db()
        summary = seed_demo_data(db)
        return {"status": "ok", "mode": "demo", **summary}

    # ---- Frontend SPA Static Serving ----

    if WEB_DIST_DIR.exists():
        assets_dir = WEB_DIST_DIR / "assets"
        if assets_dir.exists():
            app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

    @app.get("/{full_path:path}")
    def spa_fallback(full_path: str) -> Response:
        if full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="API endpoint not found")
        if WEB_DIST_DIR.exists():
            candidate = (WEB_DIST_DIR / full_path).resolve()
            if full_path and candidate.is_file() and str(candidate).startswith(str(WEB_DIST_DIR.resolve())):
                return FileResponse(candidate)
            index_file = WEB_DIST_DIR / "index.html"
            if index_file.exists():
                return FileResponse(index_file)
        return Response(
            content=(
                "<html><body style='font-family:Inter,sans-serif;padding:2rem;background:#0b0b0f;color:#fafafa'>"
                "<h1>Open Creative Analytics API</h1>"
                "<p>Frontend build not found at <code>./web/dist</code>. Run <code>cd web && npm install && npm run build</code>.</p>"
                "<p>API Health: <a style='color:#38bdf8' href='/api/health'>/api/health</a></p>"
                "</body></html>"
            ),
            media_type="text/html",
        )

    return app


app = create_app()
