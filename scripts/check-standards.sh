#!/usr/bin/env bash
# Reglas mecánicas del repo. Juicio → docs/coding-standards.md.
# Soporta `--file <path>` para chequeo incremental rápido (ej. agent PostToolUse hooks).
set -euo pipefail
export GIT_PAGER=cat PAGER=cat

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

SINGLE_FILE=""
if [ "${1:-}" = "--file" ]; then
  if [ -z "${2:-}" ]; then
    echo "Uso: $0 [--file <path>]" >&2
    exit 2
  fi
  SINGLE_FILE="$2"
  SINGLE_FILE="${SINGLE_FILE#"$ROOT/"}"
  SINGLE_FILE="${SINGLE_FILE#./}"
  [ -f "$SINGLE_FILE" ] || exit 0
fi

fail=0

check_src_file() {
  local f="$1"
  if grep -nE 'text-\[[0-9.]+(px|rem)\]' "$f"; then
    echo "✗ $f: text-[Npx]: usá la escala Tailwind (text-sm, text-lg…)" >&2
    fail=1
  fi
  if grep -nE 'rounded-\[[0-9.]+(px|rem)\]' "$f"; then
    echo "✗ $f: rounded-[Npx]: usá los tokens de radio en index.css (rounded-xl, rounded-menu…)" >&2
    fail=1
  fi
  if grep -nE '\.from\(["'\''](notebooks|notes|habits)["'\'']\)\.delete\(' "$f"; then
    echo "✗ $f: hard-delete prohibido en notebooks/notes/habits (ADR 0002: soft-delete con deleted_at)" >&2
    fail=1
  fi
  if [ "$f" = "src/main.tsx" ] || [ "$f" = "src/app.tsx" ]; then
    if grep -nE '^[[:space:]]*import[[:space:]].*from[[:space:]]+["'\''](@tiptap/|lowlight|shiki|katex|prettier)' "$f" | grep -vE '^[0-9]+:[[:space:]]*import[[:space:]]+type\b'; then
      echo "✗ $f: import estático pesado en entry (debe quedar lazy para proteger el bundle inicial)" >&2
      fail=1
    fi
  fi
}

check_scratch_file() {
  local f="$1"
  [ -f "$f" ] || return 0
  grep -qE '^(\*\*Status:\*\*|Status:)[[:space:]]*resolved\b' "$f" || return 0
  if grep -nE '^- \[ \]' "$f" || grep -nE '^- \[x\]' "$f" | grep -v ' — MET '; then
    echo "✗ $f: resuelto con checkbox abierto o sin evidencia MET" >&2
    fail=1
    return 0
  fi
  while IFS= read -r line; do
    if ! printf '%s' "${line##* — MET }" | grep -qE '[A-Za-z0-9_./@-]+:[0-9]+(-[0-9]+)?'; then
      echo "✗ $f: '— MET' sin cita path:line → $line" >&2
      fail=1
    fi
  done < <(grep -E '^- \[x\]' "$f" || true)
  local refs ref path range start end
  # Sólo lo que sigue a "— MET": el texto del checkbox puede traer un "4:1".
  refs=$(grep -E '^- \[x\]' "$f" | sed 's/.* — MET //' | grep -oE '[A-Za-z0-9_./@-]+:[0-9]+(-[0-9]+)?' || true)
  for ref in $refs; do
    path=${ref%%:*}
    range=${ref#*:}
    start=${range%%-*}
    end=${range##*-}
    if [ ! -f "$path" ] || [ "$start" -lt 1 ] || [ "$start" -gt "$end" ] || [ "$end" -gt "$(wc -l < "$path")" ]; then
      echo "✗ $f: evidencia rota → $ref" >&2
      fail=1
    fi
  done
}

if [ -n "$SINGLE_FILE" ]; then
  case "$SINGLE_FILE" in
    src/*) check_src_file "$SINGLE_FILE" ;;
    .scratch/*/issues/*.md) check_scratch_file "$SINGLE_FILE" ;;
  esac
  exit $fail
fi

# 1. Escala de texto: sin text-[Npx] hardcodeado.
if git --no-pager grep --untracked -nE 'text-\[[0-9.]+(px|rem)\]' src; then
  echo "✗ text-[Npx]: usá la escala Tailwind (text-sm, text-lg…)" >&2
  fail=1
fi

# 2. Escala de radios (docs/design-system.md): sin rounded-[Npx] sueltos.
if git --no-pager grep --untracked -nE 'rounded-\[[0-9.]+(px|rem)\]' src; then
  echo "✗ rounded-[Npx]: usá los tokens de radio en index.css (rounded-xl, rounded-menu…)" >&2
  fail=1
fi

# 3. Soft delete (ADR 0002): la app nunca hace .delete() en notebooks/notes/habits.
if git --no-pager grep --untracked -nE '\.from\(["'\''](notebooks|notes|habits)["'\'']\)\.delete\(' src; then
  echo "✗ hard-delete prohibido en notebooks/notes/habits (ADR 0002: soft-delete con deleted_at)" >&2
  fail=1
fi

# 4. Frontera de bundle inicial (performance): sin imports estáticos pesados en main/app.
for entry in src/main.tsx src/app.tsx; do
  [ -f "$entry" ] || continue
  if grep -nE '^[[:space:]]*import[[:space:]].*from[[:space:]]+["'\''](@tiptap/|lowlight|shiki|katex|prettier)' "$entry" | grep -vE '^[0-9]+:[[:space:]]*import[[:space:]]+type\b'; then
    echo "✗ $entry: import estático pesado en entry (debe quedar lazy para proteger el bundle inicial)" >&2
    fail=1
  fi
done

# 5. Sensor de la regla Done (AGENTS.md). Juicio (¿la línea cumple?) → humano.
#    Acotado a tickets tocados o del feature actual para no fallar por tickets históricos:
#    usa CHECK_SCRATCH=<slug|all>, o auto-detecta PR diff (CI) / staged + .scratch/<rama>/ (local).
scratch_list=""
if [ "${CHECK_SCRATCH:-}" = "all" ]; then
  for f in .scratch/*/issues/*.md; do
    [ -e "$f" ] && scratch_list="${scratch_list}${f}"$'\n'
  done
elif [ -n "${CHECK_SCRATCH:-}" ]; then
  for f in ".scratch/${CHECK_SCRATCH}/issues/"*.md; do
    [ -e "$f" ] && scratch_list="${scratch_list}${f}"$'\n'
  done
else
  if [ -n "${GITHUB_BASE_REF:-}" ] && git rev-parse --verify "origin/${GITHUB_BASE_REF}" >/dev/null 2>&1; then
    scratch_list="${scratch_list}$(git diff --name-only --diff-filter=ACMR "origin/${GITHUB_BASE_REF}...HEAD" -- '.scratch/*/issues/*.md' 2>/dev/null || true)"$'\n'
  fi
  scratch_list="${scratch_list}$(git diff --cached --name-only --diff-filter=ACMR -- '.scratch/*/issues/*.md' 2>/dev/null || true)"$'\n'
  branch="$(git branch --show-current 2>/dev/null || true)"
  slug="${branch#*/}"
  if [ -n "$slug" ] && [ -d ".scratch/$slug/issues" ]; then
    for f in ".scratch/$slug/issues/"*.md; do
      [ -e "$f" ] && scratch_list="${scratch_list}${f}"$'\n'
    done
  fi
fi

while IFS= read -r f; do
  [ -n "$f" ] || continue
  check_scratch_file "$f"
done < <(printf '%s' "$scratch_list" | sort -u)

[ $fail -eq 0 ] || exit 1
echo "✓ estándares OK"
exit 0
