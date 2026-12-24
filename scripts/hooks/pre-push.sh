#!/usr/bin/env bash
# Red de seguridad completa antes de pushear (pre-commit corre solo lo incremental).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

./node_modules/.bin/oxfmt --check src scripts e2e
./node_modules/.bin/oxlint --deny-warnings
scripts/check-standards.sh
./node_modules/.bin/tsc -b
./node_modules/.bin/vitest run

if command -v deno >/dev/null 2>&1; then
  pnpm check:mcp
fi
