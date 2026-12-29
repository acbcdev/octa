#!/usr/bin/env bash
# Pre-commit incremental y rápido (sin overhead de pnpm por cada paso).
# La suite completa (bun test + check:mcp) corre en pre-push.
set -euo pipefail
export GIT_PAGER=cat PAGER=cat

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

staged_raw="$(git diff --cached --name-only --diff-filter=ACMR)"
[ -n "$staged_raw" ] || exit 0

fmt_files=()
lint_files=()
src_code_files=()
ts_changed=0
mcp_changed=0
market_changed=0
supabase_cfg_changed=0

while IFS= read -r f; do
  [ -n "$f" ] || continue
  case "$f" in
    src/*|scripts/*|e2e/*)
      case "$f" in
        *.ts|*.tsx|*.js|*.jsx|*.mts|*.cts|*.mjs|*.cjs|*.css|*.json) fmt_files+=("$f") ;;
      esac
      ;;
  esac
  case "$f" in
    android/*|dist/*) ;;
    *.ts|*.tsx|*.js|*.jsx|*.mts|*.cts|*.mjs|*.cjs) lint_files+=("$f") ;;
  esac
  case "$f" in
    *.ts|*.tsx|*.mts|*.cts|tsconfig*.json) ts_changed=1 ;;
  esac
  case "$f" in
    src/*.ts|src/*.tsx|src/*.js|src/*.jsx) src_code_files+=("$f") ;;
  esac
  case "$f" in
    supabase/functions/mcp/*|supabase/functions/_shared/*|src/agent/tools.ts|src/core/agent/*|src/core/lib/day-key.ts|src/core/lib/tiptap-markdown.ts|src/core/store/derive.ts|src/core/store/types.ts|src/core/types/database.ts|src/habits/habits.tools.ts|src/notebooks/notebooks.tools.ts|src/notes/notes.tools.ts|src/core/store/all-rows.ts|src/investments/format.ts|src/investments/import.ts|src/investments/investments.tools.ts|src/investments/market.ts|src/investments/portfolio.ts|src/investments/position.ts|src/investments/trm.ts|src/investments/valuation.ts|src/test/investments.ts)
      mcp_changed=1
      ;;
  esac
  case "$f" in
    supabase/functions/market/*|supabase/functions/_shared/*|src/core/types/database.ts|src/investments/market.ts|src/investments/trm.ts|src/investments/valuation.ts)
      market_changed=1
      ;;
  esac
  case "$f" in
    supabase/config.toml|supabase/templates/*) supabase_cfg_changed=1 ;;
  esac
done <<< "$staged_raw"

if [ "${#fmt_files[@]}" -gt 0 ]; then
  ./node_modules/.bin/oxfmt --check "${fmt_files[@]}"
fi

if [ "${#lint_files[@]}" -gt 0 ]; then
  ./node_modules/.bin/oxlint --deny-warnings --no-error-on-unmatched-pattern "${lint_files[@]}"
fi

scripts/check-standards.sh

if [ "$ts_changed" -eq 1 ]; then
  ./node_modules/.bin/tsc -b
fi

if [ "${#src_code_files[@]}" -gt 0 ]; then
  # --changed mira todo el working tree, no solo lo staged (igual que tsc -b arriba).
  bun test --parallel=4 --changed --pass-with-no-tests --only-failures
fi

if [ "$mcp_changed" -eq 1 ] && command -v deno >/dev/null 2>&1; then
  pnpm check:mcp
fi

if [ "$market_changed" -eq 1 ] && command -v deno >/dev/null 2>&1; then
  pnpm check:market
fi

if [ "$supabase_cfg_changed" -eq 1 ]; then
  ./node_modules/.bin/supabase config validate
fi
