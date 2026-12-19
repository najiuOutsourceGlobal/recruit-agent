# Recruit agent

An AI voice agent, **Mary**, that runs Outsource Global's recruitment phone screening calls from the CC team's call scripts, books interviews in Worknation, and hands off to a human recruiter when needed.

- Scripts are YAML step flows (`scripts/`), spoken word for word, with the AI disclosure in the greeting.
- The LLM (OpenAI by default; Claude optional via `LLM_PROVIDER=anthropic`) only interprets the candidate's replies and calls tools allowed in the current step.
- All reads and writes to Worknation and the ERP go through one tool gateway with per-call tokens, idempotency and PII masking.
- Built to run in-region (self-hosted LiveKit, Postgres, Redis, MinIO).

## Run the demo locally (no dialler needed)

You need Docker, Node 22 + pnpm, Python 3.11+ + uv, and API keys for OpenAI and Deepgram (Deepgram does both the listening and Mary's voice).

```bash
cp .env.example .env        # fill in OPENAI_API_KEY and DEEPGRAM_API_KEY
make install
make infra                  # Postgres, Redis, MinIO, LiveKit (dev mode: key devkey / secret secret)
cd apps/voice-worker && uv run python -m recruit_worker.agent download-files && cd ../..   # VAD + turn-detector models
make dev                    # gateway :8080, voice worker, demo web :3000
```

Open http://localhost:3000, pick a demo candidate and click **Start call**. Allow the microphone and talk to Mary.
For the hand-off scenario, open the **recruiter view** link in a second tab before asking for a human.

Demo candidates (mock data in `packages/adapters/src/fixtures.ts`):

| Candidate | Site | Shows |
| --- | --- | --- |
| Chiamaka | Abuja | Happy path: screening, interview booked, invite sent |
| Ibrahim | Kaduna | Applied for another role: offered the CSR opening |
| Blessing | Jos | Missing documents: told to bring certificates + WAEC/NECO |
| Tunde | Gombe | Asks for a person: transferred to the recruiter view |

Tick **Phone-line audio (8 kHz)** when rehearsing, so the demo doesn't sound better than a real phone call will.

## Tests

```bash
make test    # 19 TypeScript tests (script loader, gateway, masking) + 14 Python tests (flow, gateway client)
make lint
```

## Before live calls

1. Put the Worknation and ERP API specs in `docs/apis/` and implement `packages/adapters/src/live.ts`.
2. Replace demo site addresses with real ones from the ERP.
3. Confirm the training start time with the CC team (the interview script says 10am, the bootcamp script says 9am).
4. Connect the dialler's SIP trunk: see `docs/dialler-integration.md`.
5. Agree with the client where model processing (speech-to-text, LLM, TTS) may happen; stored call data is in-region.

Deploying: see `docs/deploy.md`.

See `docs/build-guide.md` for the full build and deploy guide (architecture, phases, demo plan, go-live checklist) and `CLAUDE.md` for the build rules and what's not built yet.
