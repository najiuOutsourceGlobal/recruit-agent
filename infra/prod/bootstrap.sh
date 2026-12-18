#!/usr/bin/env bash
# One-time setup for a fresh Ubuntu 22.04/24.04 server. Run as a sudo user:  bash bootstrap.sh
set -euo pipefail

# Docker Engine + compose plugin
if ! command -v docker >/dev/null; then
  curl -fsSL https://get.docker.com | sudo sh
fi
sudo usermod -aG docker "$USER"

# Firewall: SSH, HTTPS, LiveKit media. SIP (5060, 10000-10200/udp) only from the dialler, added later.
if command -v ufw >/dev/null; then
  sudo ufw allow OpenSSH
  sudo ufw allow 80/tcp
  sudo ufw allow 443/tcp
  sudo ufw allow 7881/tcp
  sudo ufw allow 50000:50200/udp
  sudo ufw --force enable
fi

mkdir -p ~/recruit-agent
echo "Done. Log out and back in so the docker group applies, then run the deploy workflow from GitHub."
