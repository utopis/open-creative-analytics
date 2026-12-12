# ---- Stage 1: Build React + Vite frontend ----
FROM node:20-alpine AS frontend

WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

# ---- Stage 2: Python 3.13 + uv runtime ----
FROM python:3.13-slim AS runtime

WORKDIR /app

COPY --from=ghcr.io/astral-sh/uv:latest /uv /uvx /usr/local/bin/

COPY pyproject.toml uv.lock README.md ./
COPY app ./app
COPY pipelines ./pipelines
COPY models ./models

RUN uv sync --frozen --no-dev

COPY --from=frontend /web/dist ./web/dist

RUN mkdir -p /app/data

ENV PORT=8101 \
    HOST=0.0.0.0 \
    PYTHONUNBUFFERED=1

EXPOSE 8101

CMD ["sh", "-c", "exec /app/.venv/bin/uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8101}"]
