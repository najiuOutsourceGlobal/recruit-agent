# AI recruitment calling agent: build and deploy guide

Dec 18, 2026 · @Naji

## Overview

We are building a voice agent that makes recruitment screening calls from approved call scripts. It plugs into any SIP-capable dialler, Worknation ([worknation.africa](https://worknation.africa)) for candidates, and the Outsource Global ERP ([erp.outsourceglobal.com](https://erp.outsourceglobal.com)) for roles, pay bands, sites and shifts.

The scripts are not used to fine-tune a model. Each one is written as a versioned YAML flow that the agent follows step by step. The agent can only read or change Worknation and the ERP through a tool gateway we control.

**How to use this doc with Claude Code:** create an empty repo and copy the CLAUDE.md starter (last section) into it. Then run the build phases in order, pasting each phase’s prompt into Claude Code. Each phase ends with tests that must pass before you start the next one. Worknation and the ERP start as mocks behind adapters, so you can build and test everything before their API details are confirmed.

## Decisions and open items

The first milestone is a demo for a Nigerian audience that uses the HR interview-scheduling script. The design is in-region from the start, because clients need their call data kept in-region and we are expanding across Africa.

| Topic | Decision |
| --- | --- |
| Worknation and ERP | Both have APIs and authenticate with tokens. The gateway holds the tokens; the voice worker never sees them |
| Dialler | Connects over a SIP trunk. LiveKit SIP accepts the dialler’s trunk, so it stays dialler-agnostic |
| Countries | Mostly Nigeria for now, expanding across Africa. Calling hours, consent and disclosure rules are per-country config, with Nigeria (NDPA) first |
| Data residency | Call data stays in-region: self-hosted LiveKit, Postgres, Redis and recording storage all run in the client’s region |
| First scripts | HR interview scheduling (phone screening) and the bootcamp training notice, from the CC team call scripts |

**Still open:**

- **Model processing location.** Storing call data in-region doesn’t keep the speech-to-text, LLM and text-to-speech APIs in-region: audio and text still go to those providers while the call is happening. Confirm with the client whether that’s acceptable with a data processing agreement and no retention by the providers, or whether those models must also be hosted in-region. This is the biggest open question for cost and architecture.
- **Where the API specs are.** We need Worknation and ERP API docs or an OpenAPI spec, a sandbox, and the token type (static or expiring). Put them in `docs/apis/` before Phase 2.
- **Can the dialler pass custom SIP headers** (candidate and requisition ids) when it hands off a call? If it can’t, the agent looks the candidate up by phone number.
- **The agent’s name.** The scripts say “My name is Mary”. The AI agent can use a name, but it must also say it’s an AI assistant (see Script format).

## Architecture and call flow

```mermaid
flowchart LR
  ORCH[Orchestrator<br/>campaigns, consent] -->|dial list| DIAL[Any dialler<br/>pacing, AMD]
  DIAL <-->|SIP| WORKER[Voice worker<br/>LiveKit Agents<br/>STT, Claude, TTS<br/>runs the script YAML]
  KB[(Knowledge base<br/>approved answers)] -->|retrieval| WORKER
  WORKER <-->|tools| GW[Tool gateway<br/>auth, audit log<br/>PII masking, idempotency]
  GW <--> WN[Worknation<br/>candidates]
  GW <--> ERP[OG ERP<br/>roles, pay]
  DIAL -->|transfer| REC[Recruiter]
  WORKER -->|transcript| POST[Post-call<br/>summary, fields, QA]
  POST -->|write-back| GW
  style WORKER stroke-width:3px
```

*Every outside system is reached only through the tool gateway.*

The voice worker (highlighted) is the only part that talks to the candidate. Only the tool gateway touches Worknation and the ERP.

A single call goes like this:

1. The orchestrator chooses who to call and either hands the dial list to the dialler or places the call itself through LiveKit’s outbound trunk.
2. When the candidate answers, the dialler bridges the call to LiveKit SIP and passes the candidate and requisition ids as SIP headers.
3. LiveKit starts a room and sends the voice worker in, which loads the candidate and role through `get_call_context` and runs the script one step at a time.
4. During the call, the worker calls gateway tools to record answers, look up approved answers and book an interview. If the candidate asks for a human or a guardrail triggers, it transfers the call to a recruiter.
5. When the call ends, the post-call service turns the transcript into structured fields and a QA score, then writes the outcome back to Worknation and the dialler through the gateway.

## Tech stack and repo layout

The voice worker is written in Python on LiveKit Agents, because its SIP, turn-taking and plugin support are most mature there. Everything else is TypeScript, so most of the code stays in one language.

| Part | Choice | Notes |
| --- | --- | --- |
| Voice runtime | Self-hosted LiveKit server + LiveKit SIP, with the LiveKit Agents worker (Python) | Runs in the client’s region; peers with the dialler’s SIP trunk |
| Speech-to-text | Deepgram (streaming) to start | Test it on Nigerian-accented English and local names (Abuja, Kaduna, Gombe, Jos, WAEC, NECO); you can swap it through the plugin |
| LLM | Claude via the Anthropic plugin | A fast model for the live call, a larger one for post-call extraction; where it runs depends on the processing-location question |
| Text-to-speech | Deepgram Aura-2 (same key as speech-to-text) | No Nigerian-accented voice in the catalogue; test the British or other English voices with listeners from your target audience. ElevenLabs or Cartesia remain options |
| Tool gateway, orchestrator, post-call | Node 22, TypeScript, Fastify | One service each, in a pnpm monorepo |
| Data | Postgres (calls, turns, outcomes), S3-compatible storage such as MinIO (recordings) | In-region; Prisma or Drizzle for migrations |
| Queue | Redis + BullMQ | Campaign jobs and post-call jobs |
| Observability | OpenTelemetry traces + structured logs | In-region collector; personal data masked |

```text
recruit-agent/
├─ CLAUDE.md
├─ scripts/                  # call scripts as YAML, versioned
│  └─ screening-v1.yaml
├─ apps/
│  ├─ voice-worker/          # Python, LiveKit Agents
│  ├─ gateway/               # TS: tool API, adapters, auth, audit
│  ├─ orchestrator/          # TS: campaigns, call windows, consent, retries
│  └─ postcall/              # TS: summary, extraction, write-back, QA score
├─ packages/
│  ├─ script-schema/         # zod + JSON Schema for script YAML
│  ├─ adapters/              # worknation + erp: interface, mock, real
│  └─ shared/                # types, logging, tracing
├─ evals/                    # simulated-caller personas + scoring
├─ infra/                    # docker-compose, Dockerfiles, LiveKit SIP config
└─ .github/workflows/        # CI: lint, test, evals, deploy
```

## Script format and tool contracts

A call script is a YAML file of steps. Each step has a short goal, the exact lines that must be said, the fields to capture with validation rules, the tools allowed in that step, and where to go next. The voice worker loads one step at a time into the LLM’s instructions, which keeps the agent on script. Recruiters can edit the YAML without touching any code.

Below is the CC team’s HR interview-scheduling script as a flow. The wording comes from the script. Two changes were needed for an AI caller: it says it’s an AI assistant, and the training time, the site address and the links come from data instead of being typed into the script.

```yaml
id: hr-interview-scheduling
version: 1
language: en-NG
agent_name: Mary
context: [candidate, role, site, training]   # from Worknation + ERP via get_call_context
steps:
  - id: greet
    must_say: ["Hello, good {time_of_day}. My name is Mary, an AI assistant calling from Outsource Global Technologies Limited. Am I speaking to {candidate.first_name}?"]
    on: { confirmed: purpose, wrong_person: close_wrong_person, busy: callback }
  - id: purpose
    branch_on: candidate.applied_role
    cases:
      customer_service_representative:
        must_say: ["This call is in regard to your application for the position of Customer Service Representative at Outsource Global."]
        next: location
      other:
        must_say: ["We have an opening for a Customer Service Representative at Outsource Global, which we believe might interest you. Is this something you might be interested in?"]
        on: { yes: location, no: close_not_interested }
  - id: location
    ask: "Could you please confirm your location with us?"
    capture: { location: { type: string, required: true } }
    tools: [record_screening_answer]
    next: skills
  - id: skills
    ask: "At Outsource Global, we're seeking people who communicate effectively and can type on a computer. Is this a skill you possess?"
    capture: { has_core_skills: { type: boolean } }
    next: background
  - id: background
    ask: "Tell me briefly about yourself: your highest qualification and previous work experience."
    capture: { highest_qualification: { type: string }, work_experience: { type: string } }
    next: training_terms
  - id: training_terms
    must_say: ["If you're successful at the interview, you'll do {training.duration} of physical customer service training, Monday to Friday at {training.start_time}. After that you can take up the role of Call Center Agent. Is this something you're okay with?"]
    capture: { accepts_training: { type: boolean, required: true } }
    on: { yes: schedule, no: close_not_interested }
  - id: schedule
    ask: "We're inviting you for an interview. When would be a convenient time for you to come in?"
    tools: [check_interview_slots, book_interview]
    on: { booked: invite, no_slots: callback }
  - id: invite
    must_say: ["I'll send you the interview invite. It has a link to Worknation: please register on the platform and take the customer service assessment. We'll also send a link to practise your typing speed and accuracy."]
    tools: [send_interview_invite, check_documents]
    on: { documents_ok: what_to_bring, documents_missing: missing_documents }
  - id: missing_documents
    must_say: ["You were expected to submit your documents when you applied, but we noticed they weren't provided. Please bring a hard copy of your highest educational qualification certificate and your Senior Secondary Certificate, WAEC or NECO. These documents are mandatory."]
    next: what_to_bring
  - id: what_to_bring
    must_say: ["Our location is {site.address}, {site.city}. Please come with a valid means of identification and a hard copy of your CV, and acknowledge the email once you get it."]
    next: questions
  - id: questions
    ask: "Do you have any questions?"
    tools: [search_knowledge_base, transfer_to_recruiter]
    on: { none: close }
  - id: close
    must_say: ["Thank you so much for your time."]
    tools: [set_disposition]
guardrails:
  sites: [Abuja, Kaduna, Gombe, Jos]      # never state an address that isn't in the ERP
  always_transfer_if: [asks_for_human, distressed, legal_question, pay_question]
```

The **bootcamp training notice** is a shorter flow with the same greeting. It tells the candidate the start date, says training runs Monday to Friday at {training.start\_time}, gives the venue for their site, asks them to acknowledge the email, and closes with “We look forward to seeing you!”

**Check with the CC team:** the interview script says training is at 10am, but the bootcamp script says 9am. The flows read the time from the ERP so they can’t disagree, but someone needs to confirm which time is right.

The tools are the only way the agent touches Worknation or the ERP. The gateway checks every call against a schema, logs it, and masks personal data in the logs.

| Tool | Backed by | Input | Returns |
| --- | --- | --- | --- |
| `get_call_context` | Worknation + ERP | candidate\_id, requisition\_id | Candidate first name, applied role, documents status; role, site (city, address), training duration and start time |
| `record_screening_answer` | Gateway DB, Worknation on close | call\_id, field, value | ok, or a validation error |
| `check_interview_slots` | Worknation or ERP (confirm which owns interview slots) | site, preferred time | Up to 3 open slots |
| `book_interview` | Same as above | candidate\_id, slot\_id | booking\_id |
| `send_interview_invite` | Worknation (email with the registration + assessment link) | candidate\_id, booking\_id | ok; the typing-practice link is included |
| `check_documents` | Worknation | candidate\_id | Submitted or missing, with a list |
| `search_knowledge_base` | Postgres + pgvector | query | Up to 3 approved passages with ids |
| `update_candidate_status` | Worknation | candidate\_id, status, reason | ok |
| `set_disposition` | Gateway, then the dialler | call\_id, code | ok |
| `transfer_to_recruiter` | LiveKit SIP transfer (REFER) | call\_id, reason | Transfer started, with a summary attached |

Every write tool takes an idempotency key, so a retried call can never book an interview twice.

## Build phases with Claude Code prompts

There are eight phases. Run them in order, one Claude Code session per phase, and only start the next phase once the current one’s tests pass. Paste each prompt as written. Claude Code reads CLAUDE.md for the rules that apply to every phase.

### Phase 0: Repo and tooling

```text
Set up the monorepo described in CLAUDE.md: pnpm workspaces for apps/gateway, apps/orchestrator, apps/postcall and packages/*, and a uv-managed Python project in apps/voice-worker. Add eslint, prettier, vitest, ruff, pytest, a root Makefile (dev, test, lint, evals), and infra/docker-compose.yml with Postgres 16 + pgvector, Redis 7 and MinIO. Add a GitHub Actions workflow that runs lint and tests. Don't write any app code yet. Finish by running make lint and make test.
```

### Phase 1: Script schema and loader

```text
In packages/script-schema, define the call-script format with zod (see the sample in docs/script-format.md) and export a JSON Schema for the Python side. Write a loader that validates scripts/*.yaml, resolves {placeholders} against a context object, and walks the step graph to fail on unreachable steps, missing targets and unknown tools. Add scripts/hr-interview-scheduling.yaml and scripts/bootcamp-notice.yaml from docs/script-format.md, and support branch_on/cases steps. Tests: valid script passes; each of the failures above is caught with a clear message.
```

### Phase 2: Adapters and tool gateway

```text
In packages/adapters, define TypeScript interfaces WorknationAdapter and ErpAdapter covering the tool contracts in docs/tools.md. Implement mock adapters backed by JSON fixtures. Implement live adapters from the API specs in docs/apis/, authenticating with bearer tokens read from env (handle expiry and refresh on 401 if the tokens expire); do not invent endpoints, and stop to ask if the spec is missing something a tool needs. In apps/gateway, build a Fastify service that exposes each tool as POST /tools/:name with zod validation, a per-call HMAC bearer token issued by the orchestrator, idempotency keys stored in Postgres, PII-masked audit logs, and OpenTelemetry spans. Select the adapter with ADAPTER_MODE=mock|live. Tests: contract tests for every tool against the mocks, token rejection, idempotent retries.
```

### Phase 3: Voice worker

```text
In apps/voice-worker, build a LiveKit Agents worker. When a job starts, read candidate_id and requisition_id from the SIP participant attributes (fall back to looking up the caller number), call get_call_context through the gateway, and load the script. Run the script as a state machine: for each step, set the agent instructions to that step's goal + must_say lines + guardrails, and register only that step's tools as function tools that call the gateway. Use Deepgram STT, Claude for the LLM, a TTS plugin chosen by env, Silero VAD and the turn detector, with interruptions on. Stream every turn and tool call to the gateway's /calls/:id/events endpoint. Tests: unit-test step transitions and guardrails with a fake LLM; one console-mode conversation runs end to end against the mocks.
```

### Phase 4: SIP and dialler hand-off

```text
In infra/livekit, add config and a setup script (using the LiveKit CLI/API) for: an inbound SIP trunk that accepts calls from the dialler's IP ranges, a dispatch rule that creates one room per call and dispatches the recruit-agent worker, and mapping of the X-Candidate-Id and X-Requisition-Id SIP headers to participant attributes. Add an optional outbound trunk so the orchestrator can place calls itself when a dialler can't bridge. Implement transfer_to_recruiter as a SIP REFER to RECRUITER_TRANSFER_URI with a context summary posted to the gateway first. Document in docs/dialler-integration.md exactly what any dialler must send. Test with a softphone (e.g. a SIP client pointed at the trunk).
```

### Phase 5: Post-call pipeline

```text
In apps/postcall, consume call-ended events from BullMQ. For each call: build the transcript from stored turns, use Claude with a JSON schema to produce a summary, the structured screening fields, a disposition and a QA score (script adherence, consent captured, guardrail breaches). Write the fields back through the gateway (update_candidate_status, set_disposition), store the recording in the bucket with a retention date, and flag calls with low QA scores for human review. Tests: fixture transcripts produce the expected JSON; write-back is idempotent.
```

### Phase 6: Orchestrator

```text
In apps/orchestrator, build campaigns: a campaign = script id + requisition + candidate list. Enforce per-country calling hours, a do-not-call list, consent status, a max of 3 attempts with backoff, and concurrency limits. Two modes: (a) export a dial list / push to the dialler via a generic webhook and let it bridge answered calls to LiveKit, or (b) place calls via the outbound trunk. Issue the per-call gateway token. Expose a small REST API and a read-only admin page listing campaigns, live calls and outcomes. Tests: calling-hour and retry rules, DNC blocking.
```

### Phase 7: Evaluation harness

```text
In evals/, build a simulated-caller harness: a second LiveKit agent plays a candidate persona (cooperative, confused, hostile, off-topic, asks for a human, heavy background noise via audio mixing) against the real worker over the mocks. Score each run with the postcall QA scorer plus hard checks: AI disclosure said, consent captured before screening, no pay quoted outside the band, transfer happened when asked. Output a markdown report and fail CI if any hard check fails or adherence drops below the threshold in evals/config.yaml. Start with 10 personas x 3 runs.
```

## Environment variables and secrets

Secrets go in the host’s secret store, never in the repo. Locally, `.env` is git-ignored and `.env.example` lists the names only.

| Variable | Used by | Purpose |
| --- | --- | --- |
| `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` | voice-worker, orchestrator, infra | Self-hosted LiveKit server access |
| `OPENAI_API_KEY` | voice-worker, postcall | OpenAI LLM for live calls and extraction (default; `LLM_PROVIDER=anthropic` + `ANTHROPIC_API_KEY` to use Claude) |
| `DEEPGRAM_API_KEY` | voice-worker | Speech-to-text |
| `TTS_PROVIDER`, `TTS_API_KEY`, `TTS_VOICE_ID` | voice-worker | Text-to-speech |
| `GATEWAY_URL`, `GATEWAY_SIGNING_SECRET` | all services | Tool calls and per-call tokens |
| `ADAPTER_MODE` | gateway | `mock` or `live` |
| `WORKNATION_BASE_URL`, `WORKNATION_API_TOKEN` | gateway | Worknation API base URL and token |
| `ERP_BASE_URL`, `ERP_API_TOKEN` | gateway | ERP API base URL and token |
| `DATABASE_URL`, `REDIS_URL` | gateway, orchestrator, postcall | Postgres and queue |
| `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` | postcall | Recordings |
| `RECRUITER_TRANSFER_URI` | voice-worker | Where escalated calls go (SIP URI or number) |
| `DIALLER_ALLOWED_CIDRS` | infra | IP ranges allowed on the inbound SIP trunk |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | all services | Traces |

## Deployment

Everything runs in-region from day one. Every service ships as a Docker image built in CI, and the rollout goes in four steps, each riskier than the last: a demo, staging, a pilot, then production.

1. **In-region infrastructure.** Provision VMs in a Nigerian data centre, or the region the client approves. Run LiveKit server and LiveKit SIP (public UDP for RTP, ports 5060/5061 for SIP, allow-listed to the dialler’s trunk IPs), plus Postgres with pgvector, Redis, MinIO for recordings, and the four app containers under Docker Compose to start, Kubernetes later. Repeat this setup for each new country’s region as you expand.
2. **Demo (Nigerian audience).** Use `ADAPTER_MODE=mock` with realistic Nigerian candidate fixtures and the HR interview-scheduling flow. Call a softphone or staff phone through the dialler’s SIP trunk. Rehearse with the eval personas until the accent, the pace and the transfer to a human all sound natural.
3. **Pilot (live APIs, internal numbers).** Switch to `ADAPTER_MODE=live` once the Worknation and ERP adapters pass contract tests against their sandboxes with real tokens. Call only staff test numbers.
4. **Production.** Start with one site (for example Abuja), at most 20 concurrent calls, and a recruiter monitoring. Add Kaduna, Gombe and Jos once QA scores and transfer rates hold steady for a week.

**Release process (in Claude Code):** use a prompt like this to add deployment to the CI workflow.

```text
Add a deploy workflow: on merge to main, build and push Docker images for gateway, orchestrator, postcall and voice-worker; run DB migrations; deploy to staging; run the eval suite against staging; require a manual approval to promote the same image tags to production. Script changes (scripts/*.yaml) follow the same path so a new script version is always evaluated before it reaches candidates.
```

**Expanding to other African countries:** each country gets its own calling-hours, consent and disclosure config. If its data has to stay in that country, it also gets its own in-region deployment of the same images, with an orchestrator per region so candidate data never crosses borders.

## Demo plan (without the dialler)

The whole conversation can be demoed without the dialler: the scripted call, the branching, the Worknation and ERP updates, the hand-off to a human and the post-call results. That’s because the voice worker joins a LiveKit room, and it works the same whether the candidate arrives over the phone or from a browser. The dialler only adds pacing across a call list, answering-machine detection and telephone audio.

### What to build for it

Build a small web demo client after Phase 3 (voice worker). Phase 4 (SIP) isn’t needed for the demo.

```text
In apps/demo-web, build a Next.js app using LiveKit's React components. A "Start call" button creates a room with candidate_id/requisition_id from a picker of demo candidates and dispatches the recruit-agent worker. Layout: left = call controls + live transcript; right = a step tracker for the script (greet → … → close, current step highlighted), a live feed of tool calls from the gateway events endpoint, and a candidate card that updates as answers are recorded. After hang-up, show the post-call result: summary, captured fields, interview booking, disposition and QA score. Add a second route /recruiter that joins as the human when transfer_to_recruiter fires, showing the hand-off summary. Add a toggle that downsamples mic audio to 8 kHz to mimic a phone line. Seed realistic Nigerian demo candidates (one per scenario below) in the mock fixtures.
```

If you can get a SIP trunk and a phone number from any SIP provider, also point it at LiveKit SIP. Then Mary can make one real phone call during the demo, either to a volunteer or from the audience to her number. It goes through the same SIP path the dialler will use later.

### Run sheet

1. **Happy path (3 min).** A volunteer plays a candidate who applied for Customer Service Representative. Mary confirms their location, skills, background and the training terms, books an interview at the Abuja site, and sends the invite. The email with the Worknation link arrives on screen before the call ends.
2. **Applied for another role.** Mary offers the Customer Service opening instead and continues once the candidate agrees, showing the script branching.
3. **Missing documents.** The candidate’s record has no documents, so Mary tells them to bring their highest qualification certificate and their WAEC or NECO certificate.
4. **“Can I talk to a person?”** The call moves to the /recruiter tab with a summary of what was covered so far.
5. **Messy caller.** Someone interrupts, gives unclear answers and mixes in Pidgin. Mary re-asks once, stays on script, and transfers if she still can’t get an answer.
6. **After the calls.** Show the captured fields and QA scores. Then run 10 simulated candidates at once and show their results table to make the point about scale.

### Before the demo

- [ ] Rehearse every scenario at least 5 times with the 8 kHz toggle on, so the demo doesn’t sound better than production will
- [ ] Use only demo candidates and staff email addresses, never real applicant data
- [ ] Use mock adapters, or the Worknation and ERP sandboxes, and never production records
- [ ] Have a recorded backup video of the happy path in case the venue network fails
- [ ] Use a wired connection and a good USB mic for the volunteer; test the room’s noise beforehand
- [ ] Have someone ready to explain what is deliberately not shown yet: dialler pacing, answering-machine detection and live phone-line audio

## Compliance, testing and go-live checklist

The agent can’t call real candidates until every item below is ticked. Legal and compliance should confirm the rules for each country, because this checklist is not legal advice.

**Compliance**

- [ ] The agent says it is an AI in the first two turns of every call (enforced by the `disclose` step and an eval hard check)
- [ ] Recording consent is captured before screening; if the candidate declines, the call goes to a human or ends
- [ ] Calling hours, do-not-call list and the attempt limit are enforced per country in the orchestrator
- [ ] Data processing is documented for Nigeria’s Data Protection Act (NDPA) and for any other country you call into
- [ ] Recordings and transcripts have a retention period and get deleted automatically
- [ ] Personal data is masked in logs and traces, and access to recordings is role-based and logged

**Testing**

- [ ] Unit and contract tests pass for every service
- [ ] The eval suite passes on staging with every hard check at 100%
- [ ] Speech-to-text accuracy has been checked on recordings with Nigerian accents and common local place names
- [ ] Speech is under about 1 second from the end of the candidate’s turn at p50 and under 1.5 s at p95 on a real phone line
- [ ] A transfer to a recruiter works from every step
- [ ] Load tested at twice the planned number of concurrent calls

**Go-live**

- [ ] A recruiter reviewed 20 pilot call recordings and signed off
- [ ] There’s a kill switch: the orchestrator pauses all campaigns with one flag
- [ ] An on-call owner and a rollback plan are in place (redeploy the previous image tags and script version)

## CLAUDE.md starter

Put this file at the repo root before Phase 0. Then copy this doc’s script format and tool contracts sections into `docs/script-format.md` and `docs/tools.md`, because the phase prompts point to those files.

```markdown
# Recruit agent

Voice agent that runs recruitment screening calls from YAML call scripts.
Systems: any SIP dialler -> LiveKit SIP -> voice-worker (Python, LiveKit Agents)
-> tool gateway (TS) -> Worknation (worknation.africa) + Outsource Global ERP.

## Layout
- apps/voice-worker  Python 3.12, uv, LiveKit Agents. Runs a script as a state machine.
- apps/gateway       Fastify. The ONLY code that talks to Worknation/ERP.
- apps/orchestrator  Campaigns, calling hours, consent, retries, dialler hand-off.
- apps/postcall      Summary, extraction, write-back, QA score.
- packages/*         script-schema, adapters (interface + mock + live), shared.
- scripts/*.yaml     Call scripts. Validated by packages/script-schema.
- evals/             Simulated callers + scoring. CI gate.
- docs/              script-format.md, tools.md, dialler-integration.md.

## Rules
- Never invent Worknation or ERP endpoints. Live adapters stay stubs until docs/apis/ has their spec.
- The voice worker never calls external systems directly; only via gateway tools.
- Every write tool needs an idempotency key.
- Never log raw phone numbers, names or answers; use the shared masking logger.
- Guardrails (AI disclosure, consent, pay band, transfer on request) are enforced in code, not only in prompts.
- Check current LiveKit Agents docs before using an API; the SDK changes often.
- Keep latency in mind: no blocking work in the voice loop; post-call work goes to the queue.

## Commands
- make dev      docker compose up + all services in watch mode
- make test     vitest + pytest
- make lint     eslint + prettier --check + ruff
- make evals    simulated-caller suite against local mocks

## Definition of done for any change
Tests added, make lint/test pass, evals pass if voice-worker, scripts or prompts changed.
```
