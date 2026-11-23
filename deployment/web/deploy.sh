#!/bin/bash
# Installed root-owned, callable only through the restricted deployment account.
set -euo pipefail
[[ $# == 1 && $1 =~ ^sha256:[a-f0-9]{64}$ ]] || exit 2
cd /opt/un-ratito
exec 9>/run/lock/un-ratito-deploy.lock
flock -w 300 9
umask 077
config=$(mktemp -d /tmp/un-ratito-registry.XXXXXX)
trap 'rm -rf "$config"' EXIT
IFS= read -r token
[[ ${#token} -ge 20 && ${#token} -le 1024 ]] || exit 2
printf '%s' "$token" | docker --config "$config" login ghcr.io --username joeworld --password-stdin >/dev/null 2>&1
unset token
image="ghcr.io/joeworld/un-ratito@$1"
docker --config "$config" pull "$image"
previous=$(cat image.env 2>/dev/null || true)
# Back up only this application's persistent library before changing its image.
mkdir -p backups
if [[ -n "$previous" ]]; then
  tar -czf "backups/before-$(date -u +%Y%m%dT%H%M%SZ).tar.gz" --exclude='library/audio' -C data .
fi
printf 'RATITO_IMAGE=%s\n' "$image" > image.env
if docker compose --env-file image.env -f compose.yml up -d --wait --wait-timeout 150; then
  curl --fail --silent http://127.0.0.1:8787/healthz
else
  if [[ -n "$previous" ]]; then
    printf '%s\n' "$previous" > image.env
    docker compose --env-file image.env -f compose.yml up -d --wait --wait-timeout 150
  fi
  exit 1
fi
