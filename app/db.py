"""Thin data-access layer over DuckDB (structured for straightforward Postgres swap via DATABASE_URL)."""

from __future__ import annotations

import threading
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Iterator

import duckdb

from app.config import get_settings

# DuckDB handles concurrent reads well, but serializing writes in-process prevents lock contention.
_DB_LOCK = threading.RLock()


class Database:
    """Thin analytical DB wrapper.

    Currently executes against DuckDB (`duckdb:///...`). To migrate to Postgres for
    multi-user writes, implement the same `query`, `execute`, and `executescript`
    methods backed by `psycopg` / `sqlalchemy` when `DATABASE_URL` starts with `postgresql://`.
    """

    def __init__(self, db_path: Path | None = None) -> None:
        self.db_path = db_path or get_settings().duckdb_path
        self.db_path.parent.mkdir(parents=True, exist_ok=True)

    @contextmanager
    def connect(self, read_only: bool = False) -> Iterator[duckdb.DuckDBPyConnection]:
        with _DB_LOCK:
            conn = duckdb.connect(str(self.db_path), read_only=read_only)
            try:
                yield conn
            finally:
                conn.close()

    def query(self, sql: str, params: list[Any] | tuple[Any, ...] | None = None) -> list[dict[str, Any]]:
        """Execute a SELECT query and return rows as list of dicts."""
        with self.connect() as conn:
            cursor = conn.execute(sql, params or [])
            cols = [desc[0] for desc in cursor.description] if cursor.description else []
            rows = cursor.fetchall()
            return [dict(zip(cols, row)) for row in rows]

    def query_one(self, sql: str, params: list[Any] | tuple[Any, ...] | None = None) -> dict[str, Any] | None:
        rows = self.query(sql, params)
        return rows[0] if rows else None

    def execute(self, sql: str, params: list[Any] | tuple[Any, ...] | None = None) -> None:
        with self.connect() as conn:
            conn.execute(sql, params or [])

    def executemany(self, sql: str, params_seq: list[tuple[Any, ...]]) -> None:
        if not params_seq:
            return
        with self.connect() as conn:
            conn.begin()
            try:
                conn.executemany(sql, params_seq)
                conn.commit()
            except Exception:
                conn.rollback()
                raise

    def init_schema(self) -> None:
        """Create schemas and base raw/state tables if they do not exist."""
        ddl = """
        CREATE SCHEMA IF NOT EXISTS raw;
        CREATE SCHEMA IF NOT EXISTS analytics;

        CREATE TABLE IF NOT EXISTS raw.meta_ads (
            ad_id VARCHAR PRIMARY KEY,
            ad_name VARCHAR NOT NULL,
            adset_id VARCHAR,
            adset_name VARCHAR,
            campaign_id VARCHAR,
            campaign_name VARCHAR,
            creative_id VARCHAR,
            status VARCHAR DEFAULT 'ACTIVE',
            thumbnail_url VARCHAR,
            preview_style VARCHAR,
            video_duration_sec DOUBLE,
            media_type VARCHAR DEFAULT 'video',
            destination_url VARCHAR,
            created_time TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS raw.meta_insights (
            ad_id VARCHAR NOT NULL,
            date DATE NOT NULL,
            spend DOUBLE DEFAULT 0,
            impressions BIGINT DEFAULT 0,
            clicks BIGINT DEFAULT 0,
            purchases BIGINT DEFAULT 0,
            purchase_value DOUBLE DEFAULT 0,
            video_play_actions BIGINT DEFAULT 0,
            video_3s_views BIGINT DEFAULT 0,
            video_thruplays BIGINT DEFAULT 0,
            video_p25_watched BIGINT DEFAULT 0,
            video_p50_watched BIGINT DEFAULT 0,
            video_p75_watched BIGINT DEFAULT 0,
            video_p100_watched BIGINT DEFAULT 0,
            PRIMARY KEY (ad_id, date)
        );

        CREATE TABLE IF NOT EXISTS raw.tiktok_ads (
            ad_id VARCHAR PRIMARY KEY,
            ad_name VARCHAR NOT NULL,
            adgroup_id VARCHAR,
            adgroup_name VARCHAR,
            campaign_id VARCHAR,
            campaign_name VARCHAR,
            creative_id VARCHAR,
            status VARCHAR DEFAULT 'ACTIVE',
            thumbnail_url VARCHAR,
            preview_style VARCHAR,
            video_duration_sec DOUBLE,
            media_type VARCHAR DEFAULT 'video',
            destination_url VARCHAR,
            created_time TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS raw.tiktok_insights (
            ad_id VARCHAR NOT NULL,
            date DATE NOT NULL,
            spend DOUBLE DEFAULT 0,
            impressions BIGINT DEFAULT 0,
            clicks BIGINT DEFAULT 0,
            conversions BIGINT DEFAULT 0,
            conversion_value DOUBLE DEFAULT 0,
            video_play_actions BIGINT DEFAULT 0,
            video_watched_2s BIGINT DEFAULT 0,
            video_watched_6s BIGINT DEFAULT 0,
            video_views_p25 BIGINT DEFAULT 0,
            video_views_p50 BIGINT DEFAULT 0,
            video_views_p75 BIGINT DEFAULT 0,
            video_views_p100 BIGINT DEFAULT 0,
            PRIMARY KEY (ad_id, date)
        );

        CREATE TABLE IF NOT EXISTS creative_tags (
            creative_key VARCHAR PRIMARY KEY,
            platform VARCHAR NOT NULL,
            ad_id VARCHAR NOT NULL,
            angle VARCHAR DEFAULT 'Untagged',
            hook_type VARCHAR DEFAULT 'Untagged',
            format VARCHAR DEFAULT 'Untagged',
            creator VARCHAR DEFAULT 'Untagged',
            landing_page VARCHAR DEFAULT 'Untagged',
            notes VARCHAR DEFAULT '',
            is_manual_override BOOLEAN DEFAULT FALSE,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS app_meta (
            key VARCHAR PRIMARY KEY,
            value VARCHAR,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
        """
        with self.connect() as conn:
            conn.execute(ddl)

    def get_meta(self, key: str, default: str | None = None) -> str | None:
        row = self.query_one("SELECT value FROM app_meta WHERE key = ?", [key])
        return row["value"] if row else default

    def set_meta(self, key: str, value: str) -> None:
        self.execute(
            """
            INSERT INTO app_meta (key, value, updated_at)
            VALUES (?, ?, now())
            ON CONFLICT (key) DO UPDATE SET
                value = excluded.value,
                updated_at = excluded.updated_at
            """,
            [key, value],
        )


def get_db(db_path: Path | None = None) -> Database:
    return Database(db_path=db_path)
