.PHONY: install infra dev test test-ts test-py lint typecheck demo

install:
	pnpm install
	cd apps/voice-worker && uv sync

infra:
	docker compose -f infra/docker-compose.yml up -d

dev: infra
	pnpm --filter @recruit/gateway dev & \
	cd apps/voice-worker && uv run python -m recruit_worker.agent dev & \
	pnpm --filter @recruit/demo-web dev

test: test-ts test-py

test-ts:
	pnpm test

test-py:
	cd apps/voice-worker && uv run pytest -q

typecheck:
	pnpm typecheck

lint: typecheck
	cd apps/voice-worker && uv run ruff check .
