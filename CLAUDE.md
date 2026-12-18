# Recruit agent

Voice agent ("Mary") that runs Outsource Global's recruitment call scripts.
Systems: any SIP dialler -> LiveKit SIP (self-hosted, in-region) -> voice-worker (Python, LiveKit Agents)
-> tool gateway (TS) -> Worknation (worknation.africa) + Outsource Global ERP (erp.outsourceglobal.com).

## Layout
- apps/voice-worker  Python 3.11+, uv, LiveKit Agents 1.9. `flow.py` runs a script as a state machine (pure, unit-tested); `agent.py` is the LiveKit entrypoint.
- apps/gateway       Fastify. The ONLY code that talks to Worknation/ERP. Per-call HMAC tokens, idempotency, PII masking.
- apps/demo-web      Next.js demo client (browser call, live transcript, step tracker, tool feed, recruiter hand-off).
- packages/script-schema  zod schema + graph validation for scripts/*.yaml.
- packages/adapters  Worknation + ERP interfaces, mock (demo fixtures) and live (token-auth client; endpoints TODO).
- packages/shared    PII masking.
- scripts/*.yaml     Call scripts, from the CC team's scripts. Validated in CI.
- knowledge/faq.yaml Approved answers for search_knowledge_base.
- infra/             docker-compose (Postgres+pgvector, Redis, MinIO, LiveKit), LiveKit SIP config.
- docs/              script-format.md, tools.md, dialler-integration.md, apis/.

## Rules
- Never invent Worknation or ERP endpoints. Live adapters stay TODO until docs/apis/ has their spec.
- The voice worker never calls external systems directly; only via gateway tools.
- Scripted lines (must_say/ask) are spoken verbatim by code via session.say, never paraphrased by the LLM. The AI disclosure is in the greeting.
- The LLM may only use the current step's tools and outcomes (flow.check_tool / flow.advance enforce this).
- Every write tool needs an idempotency key.
- Never log raw phone numbers, names or answers; use @recruit/shared mask().
- Call data stays in-region: no new external service that stores call data without discussing it.
- Check current LiveKit Agents docs before using an API; the SDK changes often.
- Keep the voice loop non-blocking; slow work goes to post-call.

## Commands
- make install   pnpm install + uv sync
- make dev       infra + gateway + worker + demo web
- make test      vitest + pytest
- make lint      tsc + ruff

## Definition of done
Tests added, `make test` and `make lint` pass. If scripts/*.yaml change, the loader tests still pass on both TS and Python sides.

## Not built yet (next phases in the build guide)
- Phase 4 is partly done (infra/livekit config + SIP transfer in agent.py); needs testing against the real dialler trunk.
- Phase 5 post-call pipeline (summary, extraction, QA score, recordings to MinIO).
- Phase 6 orchestrator (campaigns, calling hours, DNC, retries).
- Phase 7 eval harness (simulated callers).
- Postgres store for the gateway (currently in-memory: fine for the demo, not for production).
