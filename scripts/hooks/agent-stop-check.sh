#!/usr/bin/env bash
# Agent Stop hook: corre tsc -b incremental (~0.8s) SOLO si quedaron archivos TS modificados.
# En turnos sin cambios de código cuesta ~10ms. Con guardia anti-loop.
set -euo pipefail

AGENT="antigravity"
if [ "${1:-}" = "--agent" ] && [ -n "${2:-}" ]; then
  AGENT="$2"
fi

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
payload="$(cat)"

allow_stop() {
  if [ "$AGENT" = "antigravity" ]; then
    printf '{"decision":"allow"}\n'
  fi
  exit 0
}

block_stop() {
  local reason="$1"
  if [ "$AGENT" = "antigravity" ]; then
    jq -nc --arg reason "$reason" '{decision: "continue", reason: $reason}'
  else
    jq -nc --arg reason "$reason" '{decision: "block", reason: $reason}'
  fi
  exit 0
}

command -v jq >/dev/null 2>&1 || allow_stop

if [ "$AGENT" = "antigravity" ]; then
  cont="$(printf '%s' "$payload" | jq -r '.continuationActive // false' 2>/dev/null || echo "false")"
  term="$(printf '%s' "$payload" | jq -r '.terminationReason // ""' 2>/dev/null || true)"
  [ "$cont" != "true" ] || allow_stop
  [ "$term" = "NO_TOOL_CALL" ] || allow_stop
else
  active="$(printf '%s' "$payload" | jq -r '.stop_hook_active // false' 2>/dev/null || echo "false")"
  [ "$active" != "true" ] || allow_stop
fi

cd "$ROOT"

# Fast-path: si no hay archivos TS/TSX o tsconfig tocados en el working tree, salir en ~10ms.
dirty_ts="$(git status --porcelain -- src/ vite.config.ts tsconfig.json tsconfig.app.json tsconfig.node.json 2>/dev/null | grep -E '\.(ts|tsx)$|tsconfig.*\.json$' || true)"
[ -n "$dirty_ts" ] || allow_stop

if ! tsc_out="$(./node_modules/.bin/tsc -b 2>&1)"; then
  trimmed="$(printf '%s\n' "$tsc_out" | head -n 40)"
  block_stop "typecheck (tsc -b) falló con cambios pendientes. Corregí los errores antes de terminar:"$'\n'"${trimmed}"
fi

allow_stop
