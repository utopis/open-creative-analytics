"""Lightweight dbt-style SQL model runner executing ./models/*.sql in lexicographical order."""

from __future__ import annotations

from pathlib import Path

from app.config import MODELS_DIR
from app.db import Database


def run_sql_models(db: Database, models_dir: Path | None = None) -> list[str]:
    """Execute all .sql files in models_dir in sorted order against the database.

    Returns the list of executed model filenames.
    """
    target_dir = models_dir or MODELS_DIR
    sql_files = sorted(target_dir.glob("*.sql"))
    executed: list[str] = []

    db.init_schema()
    with db.connect() as conn:
        for sql_file in sql_files:
            sql_text = sql_file.read_text(encoding="utf-8").strip()
            if not sql_text:
                continue
            conn.execute(sql_text)
            executed.append(sql_file.name)

    return executed
