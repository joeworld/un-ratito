#!/bin/sh
set -eu
cd -- "$(dirname -- "$(readlink -f -- "$0")")"
RATITO_PYTHON="./.venv/bin/python"
if [ ! -x "$RATITO_PYTHON" ]; then RATITO_PYTHON=/usr/bin/python3; fi
exec "$RATITO_PYTHON" app.py "$@"
