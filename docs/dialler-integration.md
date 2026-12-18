# Connecting a dialler

The agent works with any dialler that can send calls over a SIP trunk. LiveKit SIP is the SIP endpoint.

## What the dialler must do

1. Place the call and handle pacing and answering-machine detection as usual.
2. When a person answers, bridge or transfer the call to the LiveKit SIP inbound trunk URI.
3. Send these SIP headers on the INVITE (names are configurable in `infra/livekit/inbound-trunk.json`):
   - `X-Candidate-Id`: the Worknation candidate id
   - `X-Requisition-Id`: the ERP requisition id
   - `X-Script-Id` (optional): `hr-interview-scheduling` (default) or `bootcamp-notice`
4. Send traffic only from the IP ranges allow-listed on the trunk (`DIALLER_ALLOWED_CIDRS`).

If the dialler cannot send custom headers, the next step is a lookup by caller number
(`WorknationAdapter.findCandidateByPhone`), which still needs wiring into `resolve_call` in `agent.py`.

## Setup (LiveKit CLI)

```bash
lk sip inbound create infra/livekit/inbound-trunk.json
lk sip dispatch create infra/livekit/dispatch-rule.json
```

Check field names against the current LiveKit SIP docs before running: the config format changes between versions.

## Transfers

When Mary hands off, the worker sends a SIP REFER to `RECRUITER_TRANSFER_URI` (a recruiter queue or number on the
dialler). The gateway logs the reason and a summary of what was covered first.

## Dispositions

Set `DIALLER_DISPOSITION_WEBHOOK` to have the gateway POST `{call_id, candidate_id, disposition}` when a call ends.
