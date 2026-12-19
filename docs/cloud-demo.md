# Hosted demo (Vercel + Render + LiveKit Cloud)

A low-cost hosted demo, separate from the in-region production deploy in `deploy.md`.

| Part | Where | Notes |
| --- | --- | --- |
| Demo website | Vercel project `recruit-agent-demo` (https://recruit-agent-demo.vercel.app) | Password-protected (`DEMO_PASSWORD`, any username). |
| Gateway | Render web service `recruit-gateway` (https://recruit-gateway.onrender.com), Frankfurt, free plan | Builds `apps/gateway/Dockerfile` from `main` on every push. Sleeps after 15 min idle: the first call after a break waits 30–60 s. Calls are kept in memory, so a restart or sleep clears past calls. |
| Voice worker (Mary) | LiveKit Cloud agent `CA_PVwGZyn4ZLgx` (`infra/livekit-cloud/livekit.toml`), eu-central | Registers as `recruit-agent`. Don't run a local worker at the same time, or calls are split between them. |

The cloud gateway uses its own secrets, kept in the root `.env` as `CLOUD_GATEWAY_SIGNING_SECRET`,
`CLOUD_GATEWAY_ADMIN_KEY` and `CLOUD_DEMO_PASSWORD` (never committed).

## Redeploy

- **Website:** `cd apps/demo-web && vercel deploy --prod`. Settings: `vercel env ls` (GATEWAY_URL, GATEWAY_ADMIN_KEY,
  LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET, DEMO_PASSWORD).
- **Gateway:** push to `main`; Render rebuilds it. Settings in the Render dashboard (GATEWAY_SIGNING_SECRET,
  GATEWAY_ADMIN_KEY, ADAPTER_MODE).
- **Voice worker:** `bash infra/livekit-cloud/deploy.sh` (needs `lk`, signed in with `lk cloud auth`). Logs:
  `cd infra/livekit-cloud && lk agent logs`. Change secrets: `lk agent update-secrets --secrets-file <file>` in that folder.

## Local development again

Run the three services as in the README. To use your local worker, pause the cloud agent first, or point the local
`.env` at a different LiveKit project.
