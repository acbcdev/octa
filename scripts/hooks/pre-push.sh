#!/usr/bin/env bash
# Red de seguridad completa antes de pushear (pre-commit corre solo lo incremental).
set -euo pipefail
export GIT_PAGER=cat PAGER=cat

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

./node_modules/.bin/oxfmt --check src scripts e2e
./node_modules/.bin/oxlint --deny-warnings
scripts/check-standards.sh
./node_modules/.bin/tsc -b
CI=1 ./node_modules/.bin/vitest run --reporter=dot --silent=passed-only

if command -v deno >/dev/null 2>&1; then
  pnpm check:mcp
fi
