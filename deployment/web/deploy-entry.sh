#!/bin/bash
# Forced SSH command; this key cannot open a shell or forward ports.
set -euo pipefail
if [[ ${SSH_ORIGINAL_COMMAND:-} =~ ^deploy\ (sha256:[a-f0-9]{64})$ ]]; then
  exec sudo -n /usr/local/sbin/un-ratito-deploy "${BASH_REMATCH[1]}"
fi
printf 'Only Un Ratito deployments are allowed.\n' >&2
exit 1
