#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

# 1. Auto-copy .env.example to .env if missing
if [ ! -f ".env" ] && [ -f ".env.example" ]; then
  echo "==> Creating .env from .env.example..."
  cp .env.example .env
fi

# Resolve PORT and HOST (shell env overrides .env; defaults: 8101 / 0.0.0.0)
if [ -z "${PORT:-}" ] && [ -f ".env" ]; then
  ENV_PORT="$(grep -E '^PORT=' .env | tail -n 1 | cut -d '=' -f 2- | tr -d '[:space:]"'\''' || true)"
  if [ -n "$ENV_PORT" ]; then
    PORT="$ENV_PORT"
  fi
fi
if [ -z "${HOST:-}" ] && [ -f ".env" ]; then
  ENV_HOST="$(grep -E '^HOST=' .env | tail -n 1 | cut -d '=' -f 2- | tr -d '[:space:]"'\''' || true)"
  if [ -n "$ENV_HOST" ]; then
    HOST="$ENV_HOST"
  fi
fi
PORT="${PORT:-8101}"
HOST="${HOST:-0.0.0.0}"

# Validate PORT is numeric
if ! [[ "$PORT" =~ ^[0-9]+$ ]] || [ "$PORT" -lt 1 ] || [ "$PORT" -gt 65535 ]; then
  echo "ERROR: Invalid PORT '${PORT}'. Expected an integer between 1 and 65535." >&2
  exit 1
fi

# 2. Check if PORT is already in use before starting
if command -v ss >/dev/null 2>&1; then
  if ss -ltn "( sport = :${PORT} )" 2>/dev/null | grep -q ":${PORT}\b"; then
    echo "ERROR: Port ${PORT} is already in use. Stop the existing process or run with PORT=<other_port> ./start.sh" >&2
    exit 1
  fi
elif command -v lsof >/dev/null 2>&1; then
  if lsof -iTCP:"${PORT}" -sTCP:LISTEN -t >/dev/null 2>&1; then
    echo "ERROR: Port ${PORT} is already in use. Stop the existing process or run with PORT=<other_port> ./start.sh" >&2
    exit 1
  fi
elif command -v python3 >/dev/null 2>&1; then
  if ! python3 -c "import socket, sys; s = socket.socket(); s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1); s.bind(('0.0.0.0', int(sys.argv[1]))); s.close()" "$PORT" 2>/dev/null; then
    echo "ERROR: Port ${PORT} is already in use. Stop the existing process or run with PORT=<other_port> ./start.sh" >&2
    exit 1
  fi
fi

# 3. Install/sync Python dependencies if needed
if [ ! -d ".venv" ] || [ ! -x ".venv/bin/uvicorn" ]; then
  if ! command -v uv >/dev/null 2>&1; then
    echo "ERROR: 'uv' is required to install Python dependencies." >&2
    echo "Install it via: curl -LsSf https://astral.sh/uv/install.sh | sh" >&2
    exit 1
  fi
  echo "==> Installing Python dependencies with uv..."
  if [ -f "uv.lock" ]; then
    uv sync --frozen || uv sync
  else
    uv venv --python 3.13
    uv pip install -e ".[dev]"
  fi
fi

# 4. Build frontend bundle if web/dist is missing
if [ ! -d "web/dist" ] || [ ! -f "web/dist/index.html" ]; then
  echo "==> Building React frontend (./web/dist)..."
  (cd web && npm install && npm run build)
fi

echo ""
echo "==> Starting Open Creative Analytics"
echo "==> Open http://localhost:${PORT}"
echo ""

exec .venv/bin/uvicorn app.main:app --host "$HOST" --port "$PORT"
