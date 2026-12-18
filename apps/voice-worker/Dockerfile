# Build from the repo root: docker build -f apps/voice-worker/Dockerfile .
FROM python:3.12-slim
COPY --from=ghcr.io/astral-sh/uv:latest /uv /usr/local/bin/uv
WORKDIR /app/apps/voice-worker
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy
COPY apps/voice-worker/pyproject.toml apps/voice-worker/uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project
COPY apps/voice-worker ./
RUN uv sync --frozen --no-dev
COPY scripts /app/scripts
ENV SCRIPTS_DIR=/app/scripts
# Bake the VAD and turn-detector model files into the image.
RUN uv run python -m recruit_worker.agent download-files
CMD ["uv", "run", "--no-sync", "python", "-m", "recruit_worker.agent", "start"]
