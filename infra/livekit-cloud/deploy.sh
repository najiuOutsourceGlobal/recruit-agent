#!/usr/bin/env bash
# Deploys the voice worker (Mary) to LiveKit Cloud agent hosting.
#
#   bash infra/livekit-cloud/deploy.sh [region]        # region only matters on first create, e.g. eu-central
#
# lk builds from a Python agent project directory, but the worker also needs the call scripts in scripts/,
# so this assembles a build folder: the voice worker plus the scripts, with a Dockerfile that lays them out
# as /app/apps/voice-worker and /app/scripts (the same layout as apps/voice-worker/Dockerfile).
#
# First run: creates the agent with secrets taken from .env (CLOUD_* values for the cloud gateway) and saves
# livekit.toml next to this script. Later runs: deploys a new version; secrets are kept.
# Change secrets with: lk agent update-secrets --secrets-file <file> (run in a folder holding livekit.toml).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
HERE="$ROOT/infra/livekit-cloud"
LK="${LK:-$(command -v lk || echo "$HOME/.local/bin/lk")}"
REGION="${1:-eu-central}"
export LK_NO_SKILLS_PROMPT=1

BUILD="$(mktemp -d)"
SECRETS="$(mktemp)"
trap 'rm -rf "$BUILD" "$SECRETS"' EXIT

rsync -a --exclude .venv --exclude __pycache__ --exclude .pytest_cache --exclude .ruff_cache \
  "$ROOT/apps/voice-worker/" "$BUILD/"
rsync -a "$ROOT/scripts/" "$BUILD/call-scripts/"

cat > "$BUILD/Dockerfile" <<'DOCKERFILE'
FROM python:3.12-slim
COPY --from=ghcr.io/astral-sh/uv:latest /uv /usr/local/bin/uv
WORKDIR /app/apps/voice-worker
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project
COPY . ./
RUN uv sync --frozen --no-dev && mv call-scripts /app/scripts
ENV SCRIPTS_DIR=/app/scripts
# Bake the VAD and turn-detector model files into the image.
RUN uv run python -m recruit_worker.agent download-files
CMD ["uv", "run", "--no-sync", "python", "-m", "recruit_worker.agent", "start"]
DOCKERFILE
printf '.venv\n**/__pycache__\n.env\n.env.*\nlivekit.toml\n' > "$BUILD/.dockerignore"

if [[ -f "$HERE/livekit.toml" ]]; then
  cp "$HERE/livekit.toml" "$BUILD/livekit.toml"
  (cd "$BUILD" && "$LK" agent deploy -y .)
else
  # Secrets for the cloud worker, from the root .env (LiveKit Cloud supplies its own LIVEKIT_* values).
  get() { { grep -E "^$1=" "$ROOT/.env" || true; } | tail -1 | cut -d= -f2- | sed -E "s/^[\"']|[\"']$//g"; }
  : "${GATEWAY_URL:?set GATEWAY_URL to the hosted gateway, e.g. https://recruit-gateway.onrender.com}"
  {
    echo "GATEWAY_URL=$GATEWAY_URL"
    echo "GATEWAY_ADMIN_KEY=$(get CLOUD_GATEWAY_ADMIN_KEY)"
    for k in LLM_PROVIDER OPENAI_API_KEY OPENAI_MODEL DEEPGRAM_API_KEY TTS_PROVIDER TTS_VOICE_ID TTS_API_KEY \
             STT_SAMPLE_RATE INTERRUPTION_MODE; do
      v="$(get "$k")"
      if [[ -n "$v" ]]; then echo "$k=$v"; fi
    done
  } > "$SECRETS"
  chmod 600 "$SECRETS"
  (cd "$BUILD" && "$LK" agent create -y --region "$REGION" --secrets-file "$SECRETS" .)
  cp "$BUILD/livekit.toml" "$HERE/livekit.toml"
  echo "Saved $HERE/livekit.toml (commit it so later deploys update the same agent)."
fi
