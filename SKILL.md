---
name: open-creative-analytics
description: Operate Open Creative Analytics (free self-hosted creative analytics) — boot the local dashboard, connect Meta & TikTok ad accounts, query creative ROAS/hook/hold/fatigue KPIs, auto-tag ad names, export CSV reports, and manage demo vs. live mode via the local REST API.
---

# Open Creative Analytics — Operator Skill

Use this skill whenever the user wants to launch, configure, query, export from, or troubleshoot **Open Creative Analytics** (`http://localhost:8101`).

## 1. Boot & Health Check

Start the server (auto-creates `.env` from `.env.example`, installs Python deps via `uv`, builds `./web/dist`, seeds 90-day demo data on first boot):

```bash
chmod +x start.sh && ./start.sh
```

Use a custom port if `8101` is busy:

```bash
PORT=8111 ./start.sh
```

Verify the server is healthy before running API calls:

```bash
curl -s http://localhost:8101/api/health
```

Expected response includes `"status": "ok"`, `"mode": "demo" | "live"`, `"creatives_count"`, `"date_bounds"`, and `"integrations": {"meta": bool, "tiktok": bool, "slack": bool}`.

---

## 2. Live REST API Reference

Base URL: `http://localhost:8101` (replace port if `PORT` was overridden).

### Health & Metadata
- `GET /api/health` — Server status, active mode (`demo`/`live`), creative count, date bounds, integration status.
- `GET /api/overview` — Account-level KPI summary, daily trend, top creatives.
  - Query params: `start_date`, `end_date`, `platform` (`meta`|`tiktok`), `angle`, `hook_type`, `format`, `creator`, `landing_page`, `status`.
- `GET /api/taxonomy/options` — Distinct values for `angle`, `hook_type`, `format`, `creator`, `landing_page`, date bounds, and current `ad_name_regex`.

### Creatives Leaderboard, Detail & Tagging
- `GET /api/creatives` — Ranked creative list with spend, ROAS, CPA, hook rate, hold rate, video retention, and fatigue status.
  - Query params: `start_date`, `end_date`, `platform`, `angle`, `hook_type`, `format`, `creator`, `landing_page`, `status`, `fatigue_status` (`Healthy`|`Watch`|`Fatigued`), `search`, `sort_by` (default `spend`), `sort_dir` (`desc`|`asc`).
- `GET /api/creatives/export.csv` — Same filters as `/api/creatives`; returns CSV download.
- `GET /api/creatives/{creative_key}` — Full creative detail including daily time series and video retention funnel (`p25`–`p100`). Query params: `start_date`, `end_date`.
- `GET /api/creatives/{creative_key}/tags` — Read stored taxonomy tags for a creative.
- `PATCH /api/creatives/{creative_key}/tags` — Manually override tags (preserved across future live syncs).
  - JSON body: `{"angle": "...", "hook_type": "...", "format": "...", "creator": "...", "landing_page": "...", "notes": "..."}` (any subset).

### Breakdowns, Fatigue, Platform Split & Compare
- `GET /api/breakdown?dimension=angle` — Grouped KPIs by `angle`, `hook_type`, `format`, `creator`, or `landing_page`. Supports `start_date`, `end_date`, `platform`, `angle`, `hook_type`, `format`, `creator`.
- `GET /api/breakdown/export.csv?dimension=angle` — CSV export of breakdown table.
- `GET /api/fatigue` — Creative fatigue alerts (First 7D vs. Last 7D CTR/Hook/CPA decay) and account-wide decay curve. Query params: `start_date`, `end_date`, `platform`, `angle`, `format`, `include_all` (`true`|`false`).
- `GET /api/fatigue/export.csv` — CSV export of fatigue alerts.
- `GET /api/platforms` — Meta vs. TikTok efficiency split, daily comparison, and platform × format matrix. Query params: `start_date`, `end_date`, `angle`, `format`.
- `GET /api/platforms/export.csv` — CSV export of platform × format matrix.
- `GET /api/compare?ids=key1,key2` — Side-by-side comparison of up to 4 `creative_key`s. Query params: `ids` (required, comma-separated), `start_date`, `end_date`.
- `GET /api/compare/export.csv?ids=key1,key2` — CSV export of compared creatives.
- `GET /api/alerts` — Preview current winner-to-scale and fatigued-ad alert lists.

### Naming Convention Auto-Tagger
- `POST /api/taxonomy/parse-preview` — Test a named-group regex against sample ad names without saving.
  - JSON body: `{"pattern": "...", "sample_names": ["..."]}` (`sample_names` optional; defaults to 10 ads from DB).
- `POST /api/taxonomy/auto-tag` — Save `AD_NAME_REGEX` (if `pattern` provided) and re-tag creatives in DuckDB.
  - JSON body: `{"pattern": "...", "overwrite_manual": false}`.

### Settings, Live Sync & Demo Reset
- `GET /api/settings` — Current settings and integration status (secrets masked).
- `POST /api/settings` — Save `.env` updates (secrets containing `•` are ignored so masked values never clobber real tokens).
- `POST /api/sync?lookback_days=28` — Trigger live `dlt` sync from configured Meta/TikTok accounts and rebuild SQL marts.
- `POST /api/demo/reset` — Wipe and re-seed the deterministic 90-day **Aurelle Jewelry** demo dataset (switches back to `demo` mode).

---

## 3. Environment Variables & Connecting Live Accounts

All settings live in `.env` (and can also be updated via `POST /api/settings`):

| Key | Default | What It Unlocks & How to Obtain |
|---|---|---|
| `PORT` | `8101` | HTTP port for FastAPI + React UI |
| `HOST` | `0.0.0.0` | Server bind address |
| `DATABASE_URL` | `duckdb:///./data/app.duckdb` | Local DuckDB file path (or `postgresql://...` URI) |
| `META_ACCESS_TOKEN` | _(empty)_ | Unlocks live Meta ad insights. Create a **System User** in Meta Business Settings → assign Ad Account with *Analyze* → generate a non-expiring token with `ads_read` scope. |
| `META_AD_ACCOUNT_ID` | _(empty)_ | Meta Ad Account ID in `act_1234567890` format (from Ads Manager URL). |
| `META_API_VERSION` | `v21.0` | Meta Graph API version. |
| `META_LOOKBACK_DAYS` | `28` | Days of attribution history re-pulled on each Meta sync. |
| `TIKTOK_ACCESS_TOKEN` | _(empty)_ | Unlocks live TikTok ad insights. Create an app at `business-api.tiktok.com/portal/`, request `Reporting` + `Ad Management (Read)`, and complete OAuth. |
| `TIKTOK_ADVERTISER_ID` | _(empty)_ | Numeric Advertiser ID from TikTok Ads Manager. |
| `TIKTOK_API_VERSION` | `v1.3` | TikTok Business Open API version. |
| `TIKTOK_LOOKBACK_DAYS` | `28` | Days of attribution history re-pulled on each TikTok sync. |
| `AD_NAME_REGEX` | Named-group regex | Auto-parses `angle`, `hook_type`, `format`, `creator`, `landing_page` from ad names. |
| `SLACK_WEBHOOK_URL` | _(empty)_ | Optional Incoming Webhook URL for winner/fatigue Slack digests. |
| `ALERT_MIN_SPEND` | `500` | Minimum spend ($) before an ad qualifies for winner/fatigue alerts. |

---

## 4. Operator Workflows (Ready-to-Run Examples)

### Workflow A — Pull Top 10 Winning Creatives (Last 30 Days)
```bash
curl -s "http://localhost:8101/api/creatives?sort_by=roas&sort_dir=desc" | jq '.creatives[:10] | map({creative_key, platform, ad_name, spend, roas, cpa, hook_rate, hold_rate, fatigue_status})'
```

### Workflow B — Audit Fatigued Ads & Export Fatigue CSV
```bash
curl -s "http://localhost:8101/api/fatigue" | jq '{summary, fatigued: [.alerts[] | select(.fatigue_status=="Fatigued") | {ad_name, spend, ctr_decay_pct, hook_decay_pct, recommendation}]}'
curl -s "http://localhost:8101/api/fatigue/export.csv" -o fatigue-alerts.csv
```

### Workflow C — Compare Winning Angles & Formats Across Meta vs. TikTok
```bash
curl -s "http://localhost:8101/api/breakdown?dimension=angle" | jq '.rows'
curl -s "http://localhost:8101/api/platforms" | jq '.platforms'
```

### Workflow D — Connect Live Meta Account & Trigger First Sync
```bash
curl -s -X POST http://localhost:8101/api/settings \
  -H "Content-Type: application/json" \
  -d '{"META_ACCESS_TOKEN":"EAA...","META_AD_ACCOUNT_ID":"act_1234567890","META_LOOKBACK_DAYS":28}'

curl -s -X POST "http://localhost:8101/api/sync?lookback_days=28"
```
(You can also run daily syncs via cron: `.venv/bin/python -m pipelines.sync`.)

### Workflow E — Test & Apply a Custom Ad Naming Regex
```bash
curl -s -X POST http://localhost:8101/api/taxonomy/parse-preview \
  -H "Content-Type: application/json" \
  -d '{"pattern":"^(?P<angle>[^_|]+)[_|](?P<hook_type>[^_|]+)[_|](?P<format>[^_|]+)[_|](?P<creator>[^_|]+)"}'

curl -s -X POST http://localhost:8101/api/taxonomy/auto-tag \
  -H "Content-Type: application/json" \
  -d '{"overwrite_manual":false}'
```

### Workflow F — Reset Back to Clean Demo Data
```bash
curl -s -X POST http://localhost:8101/api/demo/reset
```

---

## 5. Troubleshooting

- **Port 8101 already in use:** Run `lsof -i :8101` to find the existing process, stop it, or boot on another port with `PORT=8111 ./start.sh`.
- **Missing `uv`:** Install with `curl -LsSf https://astral.sh/uv/install.sh | sh` and restart your shell.
- **Missing Node.js / frontend build:** Ensure Node 20+ is installed, then run `cd web && npm install && npm run build`.
- **Corrupted or stale DuckDB:** Stop the server, remove `data/app.duckdb*`, and re-run `./start.sh` (or call `POST /api/demo/reset` while running).
- **Live sync returns 400:** Confirm both token and account/advertiser ID are saved via `GET /api/settings`.
