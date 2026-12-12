## Open Motion — Creative Analytics Dashboard Blueprint (hook rate, hold rate, CPA by angle)

**Replaces:** Motion, Atria (analytics side), Triple Whale Creative Cockpit · **Savings:** $250–$1,000+/mo · **Difficulty:** 1 Week · **Hosting:** $0–15/mo

### What it replaces & why it's worth building
Motion's core is: pull ad-level metrics from Meta and TikTok, join them to creative thumbnails and tags, and compute creative KPIs. This is a pure data pipeline — no store access needed, read-only ad account tokens.

### Verified repos to wire together
| Repo | Stars | Last push | License | Role in this tool |
|---|---|---|---|---|
| [dlt-hub/dlt](https://github.com/dlt-hub/dlt) | ★6,203 | 2026-12-11 | Free for business (`Apache-2.0`) | Python loader that pulls Meta Ads insights into DuckDB/Postgres with incremental loads. |
| [dlt-hub/verified-sources](https://github.com/dlt-hub/verified-sources) | ★128 | 2026-11-23 | Free for business (`Apache-2.0`) | Ready-made dlt `facebook_ads` source (ads, creatives, insights). |
| [tiktok/tiktok-business-api-sdk](https://github.com/tiktok/tiktok-business-api-sdk) | ★242 | 2026-03-09 | Free for business (`MIT`) | Official TikTok Business API client for ad-level reports and video metrics. |
| [duckdb/duckdb](https://github.com/duckdb/duckdb) | ★43,922 | 2026-12-11 | Free for business (`MIT`) | Zero-ops analytics database file the dashboard reads from. |
| [dbt-labs/dbt](https://github.com/dbt-labs/dbt) | ★14,281 | 2026-12-11 | Free for business (`Apache-2.0`) | SQL models that turn raw insights into hook rate / hold rate / CPA tables. |
| [evidence-dev/evidence](https://github.com/evidence-dev/evidence) | ★7,187 | 2026-12-12 | Free for business (`MIT`) | Markdown + SQL dashboards (static site) for the creative leaderboard. |

### Architecture & data flow
1. Daily cron: dlt `facebook_ads` source → `raw.meta_ads`, `raw.meta_insights` (ad_id, date, spend, impressions, video_3_sec plays / `video_play_actions`, thruplays, p25–p100, purchases, purchase value).
2. Daily cron: TikTok SDK report call (AUCTION_AD level, metrics incl. `video_watched_2s`, `video_watched_6s`, conversions) → `raw.tiktok_ads`.
3. Creative tags come from inline manual overrides in DuckDB or from a naming convention parser (`parse_ad_name()`) on ad names (angle, hook_type, format, creator, landing_page).
4. dbt models: `creative_daily` → `creative_kpis` with hook rate = 3s views / impressions, hold rate = ThruPlays / 3s views, CTR, CPA, ROAS, and `angle_kpis` grouped by tag.
5. Evidence builds a static site: leaderboard, angle comparison, fatigue chart (CTR/CPA trend by ad age), and "winners to iterate" list; host on Cloudflare Pages.

### Glue code the build agent needs to write
- `pipelines/meta.py` — dlt pipeline using verified `facebook_ads` source, incremental by date, 28-day lookback re-pull for attribution updates.
- `pipelines/tiktok.py` — report pull with pagination, normalize to same schema.
- `parse_ad_name()` — parse naming convention like `ANGLE_HOOK_FORMAT_CREATOR_V3` into tag columns.
- dbt models `stg_meta_insights`, `stg_tiktok`, `creative_kpis`, `angle_kpis`, `fatigue_curve`.
- Evidence pages: `/leaderboard`, `/angles`, `/fatigue`, `/ad/[id]` (thumbnail + metrics).
- Optional: Slack/Email alert when an ad's CPA beats account median by 30% after $X spend.

### Hosting & ongoing cost
- GitHub Actions or a Railway cron for the daily pull: $0–5/mo.
- DuckDB file + Evidence static site on Cloudflare Pages: $0.
- Postgres instead of DuckDB if multiple users write: ≈ $5–10/mo.

### Honest gotchas & hard limits
- Meta tokens: use a System User token from Business Manager with `ads_read`; personal tokens expire.
- Meta API rate limits per ad account — pull at ad level once per day, not hourly.
- Meta's 3-second video play metric naming has changed over API versions; pin the API version and test the field names.
- TikTok Business API needs an approved developer app; approval can take days.
- Motion still wins on polished visual reports, sharing links and auto creative tagging out of the box.

---

