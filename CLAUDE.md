# Open Creative Analytics — Agent Instructions

This repository is **Open Creative Analytics** (a free, self-hosted Motion alternative on port `8101`).

## Quick Start for Coding Agents (Claude Code / Cursor / Antigravity)
1. **Read [`SKILL.md`](SKILL.md)** first for the complete REST API, `.env` keys, and operator workflows.
2. **Boot the app** by running `./start.sh` from the repo root (use `PORT=<port> ./start.sh` if `8101` is taken).
3. **Verify health** with `curl -s http://localhost:8101/api/health` and confirm `"status": "ok"`.
4. **Automate workflows via the local API** (`http://localhost:8101/api/...`):
   - Connect Meta/TikTok tokens via `POST /api/settings` and trigger `POST /api/sync` (never print raw secret tokens back to the user).
   - Pull reports (`/api/overview`, `/api/creatives`, `/api/breakdown`, `/api/fatigue`, `/api/platforms`, `/api/compare`) or export CSVs (`/api/*/export.csv`).
   - Tag creatives (`PATCH /api/creatives/{key}/tags` or `POST /api/taxonomy/auto-tag`) and reset demo data (`POST /api/demo/reset`) on request.
5. **Run tests** after code changes: `uv run --extra dev pytest -q` and `cd web && npx tsc --noEmit && npm run build`.
