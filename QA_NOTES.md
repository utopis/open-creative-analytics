# QA Notes — Open Motion

Date: 2026-12-12  
Repository: `/workspace/standalone-repos/open-motion` (`utopis/open-motion`)

---

## 1. Bugs, Holes & Polish Items Found and Fixed

1. **Unhandled HTTP 500 on invalid `start_date` / `end_date` query parameters**  
   - *Symptom:* Passing malformed dates (e.g. `start_date=not-a-date`, `end_date=2026-99-99`) to `/api/overview`, `/api/creatives`, `/api/creatives/export.csv`, `/api/creatives/{key}`, `/api/breakdown`, `/api/fatigue`, `/api/platforms`, or `/api/compare` passed raw strings into DuckDB `CAST(? AS DATE)` and returned HTTP 500 Internal Server Error.  
   - *Fix:* Added strict ISO-8601 date validation (`validate_iso_date`, `validate_filters`, including `start_date <= end_date`) in `app/analytics.py` and registered a FastAPI `ValueError` handler in `app/main.py` returning clean HTTP 400 JSON (`{"detail": "..."}`).

2. **Unvalidated `dimension` allowed filename/header injection in CSV export and misleading JSON responses**  
   - *Symptom:* `GET /api/breakdown?dimension=invalid_dim` returned HTTP 200 with `"dimension": "invalid_dim"` while silently returning `angle` data; `GET /api/breakdown/export.csv?dimension=../../evil` returned HTTP 200 with `Content-Disposition: attachment; filename="free-motion-breakdown-../../evil.csv"`.  
   - *Fix:* Enforced `validate_dimension()` against `ALLOWED_BREAKDOWN_DIMS` in `app/analytics.py` and `app/main.py`, returning HTTP 400 JSON on invalid dimensions and using the validated dimension in `open-motion-breakdown-{dim}.csv`.

3. **Unvalidated `sort_by`, `sort_dir`, `platform`, `fatigue_status`, and empty `ids` parameters**  
   - *Symptom:* Invalid enum/sort parameters (`sort_by=DROP_TABLE`, `sort_dir=sideways`, `platform=invalid`, `fatigue_status=invalid`) and empty `ids=` on `/api/compare` & `/api/compare/export.csv` silently returned HTTP 200 (or header-only empty CSV).  
   - *Fix:* Added strict allowlist checks (`ALLOWED_PLATFORMS`, `ALLOWED_FATIGUE_STATUSES`, `ALLOWED_SORT_DIRS`, `ALLOWED_SORT_COLUMNS`) in `app/analytics.py` and non-empty `ids` validation in `app/main.py`, returning HTTP 400 JSON errors.

4. **Invalid settings saved to `.env` could brick `POST /api/demo/reset` with HTTP 500**  
   - *Symptom:* `POST /api/settings` accepted invalid regexes (`AD_NAME_REGEX: "[bad(regex"`), negative numbers (`META_LOOKBACK_DAYS: -5`, `ALERT_MIN_SPEND: -10`), malformed `DATABASE_URL`, and newline characters (`\n`) without validation. Saving an invalid `AD_NAME_REGEX` caused subsequent `POST /api/demo/reset` calls to fail with HTTP 500.  
   - *Fix:* Added Pydantic validators and numeric bounds (`ge=1, le=365` for lookback days, `ge=0` for `ALERT_MIN_SPEND`, regex compilation check for `AD_NAME_REGEX`, scheme check for `DATABASE_URL`) in `app/main.py`, newline rejection and safe quote/backslash escaping in `app/config.py`, `ge=1, le=365` validation on `POST /api/sync?lookback_days=...`, and pinned `seed_demo_data()` in `app/seed.py` to `DEFAULT_AD_NAME_REGEX`.

5. **Short secret masking bug in `app/config.py` could overwrite stored tokens on save**  
   - *Symptom:* `mask_secret()` returned `"•" * len(val)` for secrets <= 8 chars (e.g. 3 bullets for a 3-char token), while `save_env_updates()` only skipped round-tripped strings containing 4 bullets (`"••••"`), causing short secrets to be overwritten with literal bullet characters on subsequent saves.  
   - *Fix:* Updated `mask_secret()` to emit at least 6 bullets for short secrets and updated `save_env_updates()` to skip any secret containing `"•"`; added safe numeric parsing fallbacks (`_safe_int`, `_safe_float`) in `app/config.py`.

6. **Empty regex patterns accepted on `/api/taxonomy/parse-preview` and `/api/taxonomy/auto-tag`**  
   - *Symptom:* Submitting `{"pattern": ""}` silently fell back to the default regex instead of rejecting empty input.  
   - *Fix:* Explicitly validated non-empty patterns in `app/main.py`, returning HTTP 400 JSON.

7. **Settings UI did not re-mask secrets immediately after saving**  
   - *Symptom:* `SettingsView.tsx` updated `settings` from the `POST /api/settings` response but did not re-sync `formValues`, leaving plaintext tokens visible in the form inputs after saving; also silently coerced `0`/invalid numbers to defaults.  
   - *Fix:* Added `syncFormFromSettings()` called on load and after save, added client-side numeric validation and `type="number"` bounds, and added loading/error states in `web/src/views/SettingsView.tsx`.

8. **Stale creative selection in Trends & Fatigue when changing global filters**  
   - *Symptom:* Switching global Platform/Angle/Format filters in `FatigueView.tsx` left `selectedKey` pointing to a creative outside the filtered list, desyncing the dropdown and trend chart.  
   - *Fix:* Automatically re-synced `selectedKey` to the first creative in the filtered `alerts` (or cleared `trendDetail` when empty) in `web/src/views/FatigueView.tsx`.

9. **Missing error states, empty states, Escape/backdrop close, and Tailwind v3 class fixes across frontend views**  
   - *Symptom:* Unhandled `.then()` rejections across views; missing empty states in `ReportsView`, `FatigueView`, `PlatformsView`, and `CreativeDetailDrawer` daily chart; `CompareView` did not react to `refreshTick` after inline tag edits and re-populated after clearing; `CreativeDetailDrawer` lacked Escape/backdrop dismissal and used invalid Tailwind v3 class `backdrop-blur-xs` (and `shadow-xs` in `ReportsView`); `web/src/api.ts` formatted FastAPI 422 array errors as `[object Object]`; mobile view hid Angle/Format filters and the AI Commerce Community CTA.  
   - *Fix:* Fixed `web/src/api.ts`, `web/src/App.tsx`, `web/src/components/CreativeDetailDrawer.tsx`, `web/src/views/LeaderboardView.tsx`, `web/src/views/ReportsView.tsx`, `web/src/views/FatigueView.tsx`, `web/src/views/PlatformsView.tsx`, and `web/src/views/CompareView.tsx`.

10. **`./start.sh` missing port-busy check and invalid `PORT` validation**  
    - *Symptom:* Running `./start.sh` when port 8101 was occupied crashed with a raw Python traceback instead of a clear error.  
    - *Fix:* Updated `start.sh` to respect `PORT`/`HOST` env overrides over `.env`, validate numeric port range (`1..65535`), and exit cleanly with a clear error message if the port is already in use.

11. **`uv sync` did not install `pytest` by default**  
    - *Symptom:* `dev` dependencies were only listed under `[project.optional-dependencies]`, so `uv sync && uv run pytest -q` failed without `--extra dev`.  
    - *Fix:* Added `[dependency-groups] dev` in `pyproject.toml` and regenerated `uv.lock`.

12. **Product branding, docs, Docker, and config alignment (`Open Motion`)**  
    - *Fix:* Replaced all `Free Motion` / `free-motion` naming with `Open Motion` / `open-motion` across `app/main.py`, `app/__init__.py`, `app/alerts.py`, `pipelines/meta.py`, `pipelines/tiktok.py`, `web/index.html`, `web/package.json`, `web/src/App.tsx`, `pyproject.toml`, `docker-compose.yml`, `.env.example`, `start.sh`, `BLUEPRINT.md`, and rewrote `README.md` to match the standalone `utopis/open-motion` format. Updated `.gitignore` to include `data/*.duckdb*` and `logs/`. Verified `Dockerfile` and `docker-compose.yml` are consistent with port `8101`.

---

## 2. Final Test & Build Results

- **Pytest (`uv sync && uv run pytest -q`):** **13 passed**, 0 failed (10 existing tests + 3 new regression tests in `tests/test_api.py`).
- **TypeScript (`cd web && npx tsc --noEmit`):** Passed with **0 errors**.
- **Production Frontend Build (`cd web && npm run build`):** Passed cleanly (`dist/index.html`, CSS, JS built in 2.37s).
- **`start.sh` checks:**
  - `PORT=8101 ./start.sh` started cleanly on port 8101.
  - Second `PORT=8101 ./start.sh` while busy exited with code `1` and printed: `ERROR: Port 8101 is already in use. Stop the existing process or run with PORT=<other_port> ./start.sh`.
  - `PORT=abc ./start.sh` exited with code `1` and printed: `ERROR: Invalid PORT 'abc'. Expected an integer between 1 and 65535.`.

---

## 3. Live API Routes Exercised (57 Checks, Zero 500s)

| Method | Route | Status | Notes |
|---|---|---:|---|
| GET | `/api/health` | 200 | `status: ok`, `mode: demo`, `creatives_count: 28` |
| GET | `/api/overview` | 200 | Blended KPIs + 90-day trend |
| GET | `/api/overview?start_date=not-a-date` | 400 | Clean JSON error |
| GET | `/api/overview?end_date=2026-99-99` | 400 | Clean JSON error |
| GET | `/api/overview?start_date=2026-12-10&end_date=2026-12-01` | 400 | Clean JSON error |
| GET | `/api/overview?platform=invalid` | 400 | Clean JSON error |
| GET | `/api/creatives` | 200 | 28 creatives |
| GET | `/api/creatives?platform=meta&sort_by=roas&sort_dir=desc` | 200 | 17 Meta creatives sorted by ROAS desc |
| GET | `/api/creatives?start_date=bad-date` | 400 | Clean JSON error |
| GET | `/api/creatives?sort_by=DROP_TABLE&sort_dir=desc` | 400 | Clean JSON error |
| GET | `/api/creatives?sort_by=spend&sort_dir=sideways` | 400 | Clean JSON error |
| GET | `/api/creatives?fatigue_status=invalid` | 400 | Clean JSON error |
| GET | `/api/creatives/export.csv` | 200 | `open-motion-creatives.csv` (28 data rows) |
| GET | `/api/creatives/export.csv?start_date=bad-date` | 400 | Clean JSON error |
| GET | `/api/creatives/meta:2385910041201` | 200 | Detail + daily + retention funnel |
| GET | `/api/creatives/meta:2385910041201?start_date=bad-date` | 400 | Clean JSON error |
| GET | `/api/creatives/meta:nonexistent` | 404 | Clean JSON error |
| GET | `/api/creatives/meta:2385910041201/tags` | 200 | Existing tags |
| GET | `/api/creatives/meta:nonexistent/tags` | 404 | Clean JSON error |
| PATCH | `/api/creatives/meta:2385910041201/tags` | 200 | Persisted tag update + SQL model rebuild |
| PATCH | `/api/creatives/meta:nonexistent/tags` | 404 | Clean JSON error |
| GET | `/api/breakdown?dimension=angle` | 200 | 6 angles |
| GET | `/api/breakdown?dimension=invalid_dim` | 400 | Clean JSON error |
| GET | `/api/breakdown?dimension=angle&start_date=bad` | 400 | Clean JSON error |
| GET | `/api/breakdown/export.csv?dimension=angle` | 200 | `open-motion-breakdown-angle.csv` (6 data rows) |
| GET | `/api/breakdown/export.csv?dimension=../../evil` | 400 | Clean JSON error |
| GET | `/api/fatigue` | 200 | Alerts + fatigue curve + counts |
| GET | `/api/fatigue?include_all=true` | 200 | All creatives included |
| GET | `/api/fatigue?start_date=bad` | 400 | Clean JSON error |
| GET | `/api/fatigue/export.csv` | 200 | `open-motion-fatigue-alerts.csv` (13 data rows) |
| GET | `/api/platforms` | 200 | Meta vs TikTok split + daily + matrix |
| GET | `/api/platforms?start_date=bad` | 400 | Clean JSON error |
| GET | `/api/platforms/export.csv` | 200 | `open-motion-platform-split.csv` (12 data rows) |
| GET | `/api/compare?ids=meta:2385910041201,meta:2385910041202` | 200 | 2 creatives + aligned series |
| GET | `/api/compare` | 422 | Missing required `ids` query param |
| GET | `/api/compare?ids=` | 400 | Clean JSON error |
| GET | `/api/compare?ids=meta:2385910041201&start_date=bad` | 400 | Clean JSON error |
| GET | `/api/compare/export.csv?ids=meta:2385910041201,meta:2385910041202` | 200 | `open-motion-compare.csv` (2 data rows) |
| GET | `/api/compare/export.csv?ids=` | 400 | Clean JSON error |
| GET | `/api/taxonomy/options` | 200 | Distinct filters + regex + date bounds |
| POST | `/api/taxonomy/parse-preview` (valid regex) | 200 | Parsed tag previews |
| POST | `/api/taxonomy/parse-preview` (invalid regex) | 400 | Clean JSON error |
| POST | `/api/taxonomy/parse-preview` (empty pattern) | 400 | Clean JSON error |
| POST | `/api/taxonomy/auto-tag` (invalid regex) | 400 | Clean JSON error |
| POST | `/api/taxonomy/auto-tag` (empty pattern) | 400 | Clean JSON error |
| GET | `/api/alerts` | 200 | Winners & fatigued alerts |
| GET | `/api/settings` | 200 | Masked integrations + DB/regex settings |
| POST | `/api/settings` (`META_LOOKBACK_DAYS: -5`) | 422 | Clean validation error |
| POST | `/api/settings` (`AD_NAME_REGEX: "[bad(regex"`) | 422 | Clean validation error |
| POST | `/api/settings` (`ALERT_MIN_SPEND: -10`) | 422 | Clean validation error |
| POST | `/api/settings` (`DATABASE_URL: "bad://db"`) | 422 | Clean validation error |
| POST | `/api/settings` (`META_AD_ACCOUNT_ID` with newline) | 400 | Clean JSON error |
| POST | `/api/sync` (unconfigured) | 400 | Clean connector guard error |
| POST | `/api/sync?lookback_days=-1` | 422 | Clean validation error |
| POST | `/api/demo/reset` | 200 | Cleanly re-seeded demo DB |
| GET | `/api/nonexistent` | 404 | Clean JSON error |
| GET | `/` | 200 | Compiled Open Motion React SPA |

---

## 4. Playwright Headless Chromium Verification (Desktop 1440px & Mobile 390px)

Executed against `http://127.0.0.1:8101` using `/usr/bin/google-chrome`:

| Page / View | Desktop (1440×900) Console Errors | Mobile (390×844) Console Errors | Horizontal Overflow (1440 / 390) |
|---|---:|---:|---|
| Leaderboard (Cards, Table, Search, Drawer + Tag Save) | 0 | 0 | No / No |
| Angles & Reports (5 Dimensions + Regex Preview) | 0 | 0 | No / No |
| Trends & Fatigue (Platform Switch + Show Healthy) | 0 | 0 | No / No |
| Meta vs TikTok (5 Metric Toggles + Format Matrix) | 0 | 0 | No / No |
| Compare (Date/Ad Age + Remove All + Picker Add) | 0 | 0 | No / No |
| Settings & Connect (Reset Demo Seed) | 0 | 0 | No / No |

- **Total page errors:** 0 (Desktop), 0 (Mobile)
- **Total unexpected failed network requests:** 0 (Desktop), 0 (Mobile)
- **Theme persistence (dark → light → reload → dark):** Verified on both Desktop and Mobile.
- **Port cleanup:** Stopped server and confirmed port `8101` is free (`ss -ltn | grep 8101` returned no listeners).
