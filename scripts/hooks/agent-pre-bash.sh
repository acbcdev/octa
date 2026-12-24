#!/usr/bin/env bash
# Agent PreToolUse hook para comandos de shell (<15ms).
# Bloquea violaciones mecánicas de AGENTS.md: uso de `npx` y bypass `--no-verify` de git hooks.
set -euo pipefail

AGENT="antigravity"
if [ "${1:-}" = "--agent" ] && [ -n "${2:-}" ]; then
  AGENT="$2"
fi

payload="$(cat)"

allow() {
  if [ "$AGENT" = "antigravity" ]; then
    printf '{"decision":"allow"}\n'
  fi
  exit 0
}

deny() {
  local reason="$1"
  if [ "$AGENT" = "antigravity" ]; then
    jq -nc --arg reason "$reason" '{decision: "deny", reason: $reason}'
    exit 0
  else
    printf '%s\n' "$reason" >&2
    exit 2
  fi
}

command -v jq >/dev/null 2>&1 || allow

if [ "$AGENT" = "antigravity" ]; then
  cmd="$(printf '%s' "$payload" | jq -r '.toolCall.args.CommandLine // ""' 2>/dev/null || true)"
else
  cmd="$(printf '%s' "$payload" | jq -r '.tool_input.command // ""' 2>/dev/null || true)"
fi

[ -n "$cmd" ] || allow

# Remueve strings entre comillas simples o dobles para evitar falsos positivos en mensajes/greps.
clean_cmd="$(printf '%s' "$cmd" | sed -E "s/'[^']*'//g; s/\"([^\"\\\\]|\\\\.)*\"//g")"

if printf '%s' "$clean_cmd" | grep -qE '(^|[;&|(])[[:space:]]*([A-Za-z_][A-Za-z0-9_]*=[^[:space:]]*[[:space:]]+)*npx([[:space:]]|$)'; then
  deny "AGENTS.md: usá pnpm (pnpm exec / pnpm dlx), nunca npx."
fi

if printf '%s' "$clean_cmd" | grep -qE '(^|[;&|(])[[:space:]]*git[[:space:]]+(commit|push)([^;&|]*[[:space:]]--no-verify([[:space:]]|$))'; then
  deny "No saltees los hooks de git con --no-verify; corregí el error que reporta el sensor."
fi

if printf '%s' "$clean_cmd" | grep -qE '(^|[;&|(])[[:space:]]*git[[:space:]]+commit([^;&|]*[[:space:]]-[a-zA-Z]*n[a-zA-Z]*([[:space:]]|$))'; then
  deny "No saltees los hooks de git con -n (--no-verify); corregí el error que reporta el sensor."
fi

allow
