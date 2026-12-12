"""Configuration & environment settings management (supports reading/writing local .env)."""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any

from dotenv import dotenv_values
from pydantic import BaseModel

PROJECT_ROOT = Path(__file__).resolve().parent.parent
ENV_FILE_PATH = PROJECT_ROOT / ".env"
DATA_DIR = PROJECT_ROOT / "data"
MODELS_DIR = PROJECT_ROOT / "models"
DEFAULT_DB_PATH = DATA_DIR / "app.duckdb"

DEFAULT_AD_NAME_REGEX = (
    r"^(?P<angle>[^_|]+)[_|](?P<hook_type>[^_|]+)[_|]"
    r"(?P<format>[^_|]+)[_|](?P<creator>[^_|]+)(?:[_|](?P<landing_page>[^_|]+))?"
)

SECRET_KEYS = {
    "META_ACCESS_TOKEN",
    "TIKTOK_ACCESS_TOKEN",
    "SLACK_WEBHOOK_URL",
}

MANAGED_ENV_KEYS = [
    "PORT",
    "DATABASE_URL",
    "META_ACCESS_TOKEN",
    "META_AD_ACCOUNT_ID",
    "META_API_VERSION",
    "META_LOOKBACK_DAYS",
    "TIKTOK_ACCESS_TOKEN",
    "TIKTOK_ADVERTISER_ID",
    "TIKTOK_API_VERSION",
    "TIKTOK_LOOKBACK_DAYS",
    "AD_NAME_REGEX",
    "SLACK_WEBHOOK_URL",
    "ALERT_MIN_SPEND",
]


class AppSettings(BaseModel):
    port: int = 8101
    host: str = "0.0.0.0"
    database_url: str = f"duckdb:///{DEFAULT_DB_PATH}"
    meta_access_token: str = ""
    meta_ad_account_id: str = ""
    meta_api_version: str = "v21.0"
    meta_lookback_days: int = 28
    tiktok_access_token: str = ""
    tiktok_advertiser_id: str = ""
    tiktok_api_version: str = "v1.3"
    tiktok_lookback_days: int = 28
    ad_name_regex: str = DEFAULT_AD_NAME_REGEX
    slack_webhook_url: str = ""
    alert_min_spend: float = 500.0

    @property
    def duckdb_path(self) -> Path:
        url = self.database_url.strip()
        if url.startswith("duckdb:///"):
            raw = url[len("duckdb:///") :]
            p = Path(raw)
            if not p.is_absolute():
                p = (PROJECT_ROOT / p).resolve()
            return p
        return DEFAULT_DB_PATH

    @property
    def meta_configured(self) -> bool:
        return bool(self.meta_access_token.strip() and self.meta_ad_account_id.strip())

    @property
    def tiktok_configured(self) -> bool:
        return bool(self.tiktok_access_token.strip() and self.tiktok_advertiser_id.strip())

    @property
    def slack_configured(self) -> bool:
        return bool(self.slack_webhook_url.strip())

    @property
    def any_live_configured(self) -> bool:
        return self.meta_configured or self.tiktok_configured


def _read_env_merged(env_path: Path | None = None) -> dict[str, str]:
    """Read .env file values overlaid with process environment variables."""
    target = env_path or ENV_FILE_PATH
    merged: dict[str, str] = {}
    if target.exists():
        raw = dotenv_values(target)
        for k, v in raw.items():
            if v is not None:
                merged[k] = v
    # Process env overrides only when non-empty (so tests / container env work cleanly)
    for key in MANAGED_ENV_KEYS + ["HOST"]:
        if key in os.environ and os.environ[key] != "":
            merged[key] = os.environ[key]
    return merged


def _safe_int(raw: str | None, default: int) -> int:
    try:
        return int(raw) if raw not in (None, "") else default
    except (TypeError, ValueError):
        return default


def _safe_float(raw: str | None, default: float) -> float:
    try:
        return float(raw) if raw not in (None, "") else default
    except (TypeError, ValueError):
        return default


def get_settings(env_path: Path | None = None) -> AppSettings:
    """Load current application settings from .env + process environment."""
    vals = _read_env_merged(env_path)
    return AppSettings(
        port=_safe_int(vals.get("PORT"), 8101),
        host=vals.get("HOST", "0.0.0.0") or "0.0.0.0",
        database_url=vals.get("DATABASE_URL") or f"duckdb:///{DEFAULT_DB_PATH}",
        meta_access_token=vals.get("META_ACCESS_TOKEN", ""),
        meta_ad_account_id=vals.get("META_AD_ACCOUNT_ID", ""),
        meta_api_version=vals.get("META_API_VERSION", "v21.0") or "v21.0",
        meta_lookback_days=_safe_int(vals.get("META_LOOKBACK_DAYS"), 28),
        tiktok_access_token=vals.get("TIKTOK_ACCESS_TOKEN", ""),
        tiktok_advertiser_id=vals.get("TIKTOK_ADVERTISER_ID", ""),
        tiktok_api_version=vals.get("TIKTOK_API_VERSION", "v1.3") or "v1.3",
        tiktok_lookback_days=_safe_int(vals.get("TIKTOK_LOOKBACK_DAYS"), 28),
        ad_name_regex=vals.get("AD_NAME_REGEX") or DEFAULT_AD_NAME_REGEX,
        slack_webhook_url=vals.get("SLACK_WEBHOOK_URL", ""),
        alert_min_spend=_safe_float(vals.get("ALERT_MIN_SPEND"), 500.0),
    )


def mask_secret(value: str) -> str:
    """Mask sensitive tokens for safe display in API responses."""
    val = (value or "").strip()
    if not val:
        return ""
    if len(val) <= 8:
        return "•" * max(6, len(val))
    return f"{val[:4]}••••••{val[-4:]}"


def _format_env_value(val: str) -> str:
    """Serialize an .env value safely, escaping quotes/backslashes when quoting."""
    if any(c in val for c in (" ", "#", '"', "'", "$")):
        escaped = val.replace("\\", "\\\\").replace('"', '\\"')
        return f'"{escaped}"'
    return val


def save_env_updates(updates: dict[str, Any], env_path: Path | None = None) -> AppSettings:
    """Persist selected configuration keys to local .env without exposing secrets.

    Masked round-tripped strings (containing bullet characters) are ignored so saving
    unrelated settings never overwrites stored secrets.
    """
    target = env_path or ENV_FILE_PATH
    existing_lines: list[str] = []
    if target.exists():
        existing_lines = target.read_text(encoding="utf-8").splitlines()

    cleaned: dict[str, str] = {}
    for k, v in updates.items():
        if k not in MANAGED_ENV_KEYS or v is None:
            continue
        str_val = str(v).strip()
        if "\n" in str_val or "\r" in str_val:
            raise ValueError(f"Setting {k} cannot contain newline characters")
        # Ignore masked round-tripped strings (any bullet char)
        if k in SECRET_KEYS and "•" in str_val:
            continue
        cleaned[k] = str_val

    updated_keys: set[str] = set()
    new_lines: list[str] = []
    for line in existing_lines:
        stripped = line.strip()
        if not stripped or stripped.startswith("#") or "=" not in line:
            new_lines.append(line)
            continue
        key = line.split("=", 1)[0].strip()
        if key in cleaned:
            new_lines.append(f"{key}={_format_env_value(cleaned[key])}")
            updated_keys.add(key)
        else:
            new_lines.append(line)

    for key, val in cleaned.items():
        if key not in updated_keys:
            new_lines.append(f"{key}={_format_env_value(val)}")

    target.write_text("\n".join(new_lines) + "\n", encoding="utf-8")

    # Also update os.environ so current process picks up new values immediately
    for key, val in cleaned.items():
        if val == "":
            os.environ.pop(key, None)
        else:
            os.environ[key] = val

    return get_settings(target)
