#!/usr/bin/env bash
# Same checks as .github/workflows/ci.yml, run locally because pushes to main skip CI.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

pnpm format:check
pnpm lint
pnpm check:standards
pnpm test
pnpm supabase:config:validate
pnpm check:mcp
pnpm check:market

# Dummy env so the budget measures the prod build. No Sentry upload from local builds.
SENTRY_UPLOAD_DISABLED=1 \
  VITE_SENTRY_DSN="https://x@o0.ingest.us.sentry.io/0" \
  VITE_SUPABASE_URL="https://x.supabase.co" \
  VITE_SUPABASE_PUBLISHABLE_KEY="x" \
  pnpm build
pnpm bundle:budget

# Android only when it changed; without a remote main to compare against, run it.
if ! git diff --quiet origin/main...HEAD -- android capacitor.config.ts; then
  pnpm android:sync
  pnpm android:check
fi
