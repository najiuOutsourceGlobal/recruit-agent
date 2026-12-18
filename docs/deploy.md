# Deploying

The deploy runs from GitHub Actions (`.github/workflows/deploy.yml`): it builds three images
(gateway, voice worker, demo web), pushes them to GitHub Container Registry, copies `infra/prod/` to your
server over SSH and starts everything with Docker Compose. It only runs when started by hand.

What runs on the server: Caddy (HTTPS), LiveKit server, Redis, the gateway, the voice worker and the demo web app.
The gateway and Redis are not reachable from the internet.

## What you need to set up once

### 1. A server in-region
- Ubuntu 22.04 or 24.04, at least 4 vCPU and 8 GB RAM, with a public IP, in a Nigerian data centre or the region the client approves.
- Copy `infra/prod/bootstrap.sh` to it and run `bash bootstrap.sh` (installs Docker, opens ports 80, 443, 7881/tcp, 50000–50200/udp).
- If the provider has its own firewall, open the same ports there.

### 2. Two domain names pointing at the server
- `DEMO_DOMAIN`, for example `demo.recruit.outsourceglobal.com`
- `LIVEKIT_DOMAIN`, for example `lk.recruit.outsourceglobal.com`

Create A records for both with the server's IP. Caddy gets HTTPS certificates automatically.

### 3. An SSH key for GitHub
On your laptop: `ssh-keygen -t ed25519 -f recruit-deploy -N ""`, then add `recruit-deploy.pub` to
`~/.ssh/authorized_keys` on the server.

### 4. GitHub settings (repo → Settings)
- **Environments → New environment → `production`**. Optionally add yourself as a required reviewer.
- **Secrets and variables → Actions → New repository secret**, add:

| Secret | Value |
| --- | --- |
| `SSH_HOST` | The server's IP or hostname |
| `SSH_USER` | The user you ran bootstrap.sh as |
| `SSH_PRIVATE_KEY` | Contents of the `recruit-deploy` private key file |
| `PROD_ENV` | The production `.env`, see below |

`PROD_ENV` (multi-line):

```
DEMO_DOMAIN=demo.recruit.outsourceglobal.com
LIVEKIT_DOMAIN=lk.recruit.outsourceglobal.com
LIVEKIT_API_KEY=<random, e.g. openssl rand -hex 8>
LIVEKIT_API_SECRET=<random, e.g. openssl rand -hex 32>
GATEWAY_SIGNING_SECRET=<random, openssl rand -hex 32>
GATEWAY_ADMIN_KEY=<random, openssl rand -hex 32>
ADAPTER_MODE=mock
ANTHROPIC_API_KEY=<from console.anthropic.com>
ANTHROPIC_MODEL=claude-haiku-5-5
DEEPGRAM_API_KEY=<from console.deepgram.com>
TTS_PROVIDER=elevenlabs
TTS_API_KEY=<from elevenlabs.io>
TTS_VOICE_ID=<a Nigerian English voice>
```

Keep `ADAPTER_MODE=mock` until the live Worknation and ERP adapters are implemented; then add
`WORKNATION_BASE_URL`, `WORKNATION_API_TOKEN`, `ERP_BASE_URL`, `ERP_API_TOKEN`.

### 5. Run it
Repo → **Actions → deploy → Run workflow**. When it finishes, open `https://DEMO_DOMAIN`.

## Notes
- The demo site has no login. It only uses demo data, but anyone with the link can start calls that use your model
  credits: share the link carefully, or put it behind Caddy `basic_auth` before sharing it widely.
- Postgres and MinIO aren't deployed yet because nothing uses them until the post-call pipeline (Phase 5) is built.
  Call records are held in the gateway's memory and are lost on restart.
- Phone calls through the dialler: `docker compose --profile sip up -d` on the server, then follow `docs/dialler-integration.md`.
