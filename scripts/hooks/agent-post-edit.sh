#!/usr/bin/env bash
# Agent PostToolUse hook tras editar/escribir archivos (<60ms por archivo).
# Auto-formatea con oxfmt y corre oxlint + check-standards solo sobre el archivo tocado.
set -euo pipefail

AGENT="antigravity"
if [ "${1:-}" = "--agent" ] && [ -n "${2:-}" ]; then
  AGENT="$2"
fi

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
payload="$(cat)"

ok() {
  if [ "$AGENT" = "antigravity" ]; then
    printf '{}\n'
  fi
  exit 0
}

report_error() {
  local msg="$1"
  if [ "$AGENT" = "antigravity" ]; then
    jq -nc --arg msg "$msg" '{overwriteResult: $msg}'
    exit 0
  else
    printf '%s\n' "$msg" >&2
    exit 2
  fi
}

command -v jq >/dev/null 2>&1 || ok

if [ "$AGENT" = "antigravity" ]; then
  err="$(printf '%s' "$payload" | jq -r '.error // ""' 2>/dev/null || true)"
  [ -z "$err" ] || ok
  file_path="$(printf '%s' "$payload" | jq -r '.toolCall.args.Path // ""' 2>/dev/null || true)"
else
  file_path="$(printf '%s' "$payload" | jq -r '.tool_input.file_path // ""' 2>/dev/null || true)"
fi

[ -n "$file_path" ] || ok

# Normalizar a ruta relativa dentro del repo; ignorar archivos fuera del repo.
case "$file_path" in
  "$ROOT"/*) rel="${file_path#"$ROOT/"}" ;;
  /*) ok ;;
  *) rel="${file_path#./}" ;;
esac

cd "$ROOT"
[ -f "$rel" ] || ok

errors=""

case "$rel" in
  src/*.ts|src/*.tsx|src/*.js|src/*.jsx|scripts/*.ts|scripts/*.tsx|scripts/*.js|scripts/*.jsx|e2e/*.ts|e2e/*.tsx|e2e/*.js|e2e/*.jsx)
    ./node_modules/.bin/oxfmt --write "$rel" >/dev/null 2>&1 || true

    if ! lint_out="$(./node_modules/.bin/oxlint --deny-warnings "$rel" 2>&1)"; then
      errors="${errors}[oxlint] ${rel}"$'\n'"${lint_out}"$'\n'
    fi

    if ! std_out="$("$ROOT/scripts/check-standards.sh" --file "$rel" 2>&1)"; then
      errors="${errors}[check-standards] ${rel}"$'\n'"${std_out}"$'\n'
    fi
    ;;
  .scratch/*/issues/*.md)
    if ! std_out="$("$ROOT/scripts/check-standards.sh" --file "$rel" 2>&1)"; then
      errors="${errors}[check-standards] ${rel}"$'\n'"${std_out}"$'\n'
    fi
    ;;
  *)
    ok
    ;;
esac

if [ -n "$errors" ]; then
  report_error "Archivo guardado (${rel}), pero los sensores detectaron errores que debés corregir:"$'\n'"${errors}"
fi

ok
