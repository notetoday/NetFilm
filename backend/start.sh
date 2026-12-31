#!/usr/bin/env bash
# Start the NetFilm backend (Node.js standard library only, no install step).
set -euo pipefail
cd "$(dirname "$0")"
exec node src/server.js
