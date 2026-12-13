# Open Creative Analytics — Free Self-Hosted Creative Analytics

Stop paying **$250+/mo** just to track creative-level ROAS, hook/hold rates, video retention curves, winning angles, and ad fatigue across Meta and TikTok.

**Open Creative Analytics** is a free, open-source, obsidian dark-mode creative analytics dashboard built by the **[AI Commerce Community](https://ai-commerce-community.up.railway.app)**. Run it locally on your own Mac/PC (or self-host via Docker) for **$0/mo** — no per-seat pricing, no ad-spend tier markups, and full ownership of your ad data in DuckDB.

---

## What It Does

- **Creative Leaderboard & Executive KPIs:** Ranks every Meta and TikTok creative by spend, revenue, ROAS, CPA, AOV, hook rate, hold rate, CTR, CPM, and spend share across preset (`7D` / `14D` / `30D` / `60D` / `90D`) or custom date windows, in card or dense table view.
- **Video Retention & Thumbstop Diagnostics:** Normalizes Meta 3-second views / ThruPlays and TikTok 2-second / 6-second views alongside `p25 → p50 → p75 → p100` video completion funnels so you can spot whether hooks or mid-video pacing are leaking spend.
- **Angle, Hook, Format, Creator & LP Breakdowns:** Automatically parses ad naming conventions with a configurable named-group regex (`AD_NAME_REGEX`) and lets you override any creative's tags inline in DuckDB without losing manual edits on future syncs.
- **Creative Fatigue Detection & Decay Curves:** Compares First 7D vs. Last 7D CTR, Hook Rate, and CPA drift per creative, flags `Healthy`, `Watch`, and `Fatigued` ads with actionable recommendations, and plots account-wide decay by ad age.
- **Meta vs. TikTok Cross-Platform Split:** Compares blended efficiency, daily spend/ROAS/CPA/Hook/CTR curves, and a platform × format matrix side by side.
- **4-Way Side-by-Side Creative Compare:** Pin up to 4 creatives to inspect KPIs, date/age trend overlays, and retention funnels in one view.
- **One-Click CSV Exports Everywhere:** Export filtered tables from Leaderboard, Breakdowns, Fatigue Alerts, Platform Split, and Compare views.
- **Instant Seeded Demo Mode:** Boots immediately with a deterministic 90-day DTC demo dataset (**Aurelle Jewelry**, 28 creatives across Meta & TikTok) clearly badged **DEMO DATA** until you connect read-only live tokens.

---

## Option 1 · 1-Prompt Setup (Claude Code / Antigravity / Cursor) — Fastest

Paste this single sentence into Claude Code, Antigravity, or Cursor:

> *"Clone `https://github.com/utopis/open-creative-analytics`, run `./start.sh` so dependencies and the frontend are built and the server starts on port 8101, verify `/api/health` returns `status: ok`, and give me the `http://localhost:8101` URL so I can explore the dashboard and connect my Meta/TikTok tokens."*

> **Built-in AI Agent Support:** This repo includes [`SKILL.md`](SKILL.md) and [`CLAUDE.md`](CLAUDE.md) at the root so Claude Code, Antigravity, and Cursor can automatically boot the app, connect your Meta/TikTok tokens, query creative KPIs, export CSVs, and run fatigue checks via the local API.

---

## Option 2 · 1-Command Terminal Setup (Mac / Linux)

Requires Python 3.13 + [`uv`](https://docs.astral.sh/uv/) and Node.js 20+.

```bash
git clone https://github.com/utopis/open-creative-analytics.git
cd open-creative-analytics
chmod +x start.sh && ./start.sh
```

Then open **`http://localhost:8101`** in your browser.

`start.sh` copies `.env.example` to `.env` if missing, checks port availability (respecting `PORT=...`), installs Python dependencies via `uv`, builds `./web/dist`, seeds demo data on first boot, and serves FastAPI + the React dashboard on port `8101`.

To run on a different port:

```bash
PORT=8102 ./start.sh
```

---

## Option 3 · Docker Compose

```bash
git clone https://github.com/utopis/open-creative-analytics.git
cd open-creative-analytics
cp -n .env.example .env
docker compose up -d --build
```

Then open **`http://localhost:8101`**. Your DuckDB database persists in `./data/app.duckdb`.

---

## Connecting Live Data

Open the **Settings & Connect** tab in the UI (saves strictly to your local `.env` with secrets masked on read) or edit `.env` directly:

| Variable | Required for Live | Default | Where to Get It |
|---|---|---|---|
| `PORT` | No | `8101` | Local or hosting HTTP port |
| `HOST` | No | `0.0.0.0` | Server bind address |
| `DATABASE_URL` | No | `duckdb:///./data/app.duckdb` | Local DuckDB file path (or Postgres URI for multi-user teams) |
| `META_ACCESS_TOKEN` | For Meta | — | **Meta Business Settings → Users → System Users** → assign Ad Account with *Analyze / View Performance* → generate a non-expiring token with `ads_read` scope |
| `META_AD_ACCOUNT_ID` | For Meta | — | Copy from Meta Ads Manager URL (format: `act_1234567890`) |
| `META_API_VERSION` | No | `v21.0` | Pinned Meta Graph API version |
| `META_LOOKBACK_DAYS` | No | `28` | Daily attribution lookback window re-pulled on sync |
| `TIKTOK_ACCESS_TOKEN` | For TikTok | — | Create an app at [TikTok Business API Portal](https://business-api.tiktok.com/portal/), request `Reporting` + `Ad Management (Read)` scopes, and authorize your Advertiser Account via OAuth |
| `TIKTOK_ADVERTISER_ID` | For TikTok | — | Numeric Advertiser ID from TikTok Ads Manager |
| `TIKTOK_API_VERSION` | No | `v1.3` | TikTok Business Open API version |
| `TIKTOK_LOOKBACK_DAYS` | No | `28` | Daily attribution lookback window re-pulled on sync |
| `AD_NAME_REGEX` | No | Named-group regex | Named capture groups: `angle`, `hook_type`, `format`, `creator`, `landing_page` |
| `SLACK_WEBHOOK_URL` | No | — | Slack App → *Incoming Webhooks* for optional winner & fatigue alerts |
| `ALERT_MIN_SPEND` | No | `500` | Minimum creative spend ($) before triggering winner/fatigue alerts |

After saving your credentials, click **Sync Live Data** in Settings (or schedule `.venv/bin/python -m pipelines.sync` on a daily cron).

---

## Architecture & Honest Limits

- **Pipeline:** `pipelines/meta.py` and `pipelines/tiktok.py` load ad metadata and daily ad-level insights via `dlt` into DuckDB `raw.*` tables, `app/parser.py` tags creatives from `AD_NAME_REGEX` (preserving manual UI overrides), and `app/models_runner.py` executes `./models/01..07_*.sql` to materialize `analytics.*` tables served by FastAPI (`app/main.py`) and the React SPA (`web/`).
- **Meta System User tokens required:** Personal Meta tokens expire; use a Business Manager System User token with `ads_read` and sync daily to stay inside rate limits.
- **Cross-platform video definitions differ:** Meta reports 3-second views and ThruPlays (15s), whereas TikTok reports 2-second (`video_watched_2s`) and 6-second (`video_watched_6s`) views. Open Creative Analytics normalizes these into Hook Rate and Hold Rate for unified reporting.
- **Single-node DuckDB by default:** Great for solo founders and small media-buying teams; migrate `DATABASE_URL` to Postgres if many users edit tags concurrently.

---

## Want to Turn Your Creative Analytics Into Winning Ads at Scale?

Knowing *which* hooks and angles win should be free. Turning those insights into repeatable scripts, UGC briefs, and high-velocity creative testing systems is what we build inside the **[AI Commerce Community](https://ai-commerce-community.up.railway.app)**.

👉 **[Check out the AI Commerce Community →](https://ai-commerce-community.up.railway.app)**

---

---

## Unlock All 13+ Free E-Commerce Repos & Private AI Agent Skills

This tool is just **1 of 13+ open-source e-commerce SaaS replacements** built by the **[AI Commerce Community](https://ai-commerce-community.up.railway.app)** — covering Creative Analytics, 1st-Party Attribution, Store & Meta Ad Spy, GEO/SEO AI Search, AI Ad Ripper, Creator CRM, Landing Page Builder, MMM Budget Planner, Server-Side Tracking, AI Helpdesk, LTV Cohorts, AI Shopping Agent, and SMS Commerce.

Inside the **[AI Commerce Community](https://ai-commerce-community.up.railway.app)** you get:
- **Every free & member-only e-commerce repo** in one place (with `SKILL.md` agent setups for Claude Code, Antigravity & Cursor)
- **Private agentic ad-creation, AI B-roll, and one-shot creative workflows**
- **50%+ off frontier AI models** and 40+ 8- and 9-figure operators sharing what is working right now

👉 **[Join the AI Commerce Community for all our other repos →](https://ai-commerce-community.up.railway.app)**


## License & Attribution

MIT License — see [LICENSE](LICENSE).

Built on top of / inspired by these open-source projects:

- **[dlt-hub/dlt](https://github.com/dlt-hub/dlt)** (`Apache-2.0`) — Incremental Python data ingestion into DuckDB.
- **[dlt-hub/verified-sources](https://github.com/dlt-hub/verified-sources)** (`Apache-2.0`) — Marketing connector ingestion patterns.
- **[duckdb/duckdb](https://github.com/duckdb/duckdb)** (`MIT`) — Embedded zero-ops analytical SQL engine.
- **[dbt-labs/dbt-core](https://github.com/dbt-labs/dbt-core)** (`Apache-2.0`) — Layered staging-to-mart SQL modeling conventions (`./models/*.sql`).
- **[evidence-dev/evidence](https://github.com/evidence-dev/evidence)** (`MIT`) — SQL-backed BI reporting workflows over DuckDB.
- **[tiktok/tiktok-business-api-sdk](https://github.com/tiktok/tiktok-business-api-sdk)** (`MIT`, API reference only) — TikTok Business API v1.3 reporting endpoint and metric specifications.
