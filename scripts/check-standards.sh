#!/usr/bin/env bash
# Reglas mecánicas del repo. Juicio → docs/coding-standards.md.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

# 1. Escala de texto: sin text-[Npx] hardcodeado.
if git grep --untracked -nE 'text-\[[0-9.]+(px|rem)\]' src; then
  echo "✗ text-[Npx]: usá la escala Tailwind (text-sm, text-lg…)" >&2
  exit 1
fi

# 2. Sensor de la regla Done (AGENTS.md). Juicio (¿la línea cumple?) → humano.
#    .scratch está en .gitignore → solo corre en pre-commit local, CI no lo ve.
#    Acotado al feature actual para no fallar por tickets de ramas sin mergear:
#    usa CHECK_SCRATCH=<slug|all>, o auto-detecta .scratch/<rama>/ si existe.
files=()
if [ "${CHECK_SCRATCH:-}" = "all" ]; then
  files=(.scratch/*/issues/*.md)
elif [ -n "${CHECK_SCRATCH:-}" ]; then
  files=(".scratch/${CHECK_SCRATCH}/issues/"*.md)
else
  branch="$(git branch --show-current 2>/dev/null || true)"
  slug="${branch#*/}"
  if [ -n "$slug" ] && [ -d ".scratch/$slug/issues" ]; then
    files=(".scratch/$slug/issues/"*.md)
  fi
fi

for f in ${files[@]+"${files[@]}"}; do
  [ -e "$f" ] || continue
  grep -qE '^(\*\*Status:\*\*|Status:)[[:space:]]*resolved\b' "$f" || continue
  if grep -nE '^- \[ \]' "$f" || grep -nE '^- \[x\]' "$f" | grep -v ' — MET '; then
    echo "✗ $f: resuelto con checkbox abierto o sin evidencia MET" >&2; exit 1
  fi
  while IFS= read -r line; do
    if ! printf '%s' "$line" | grep -qE '[A-Za-z0-9_./@-]+:[0-9]+(-[0-9]+)?'; then
      echo "✗ $f: '— MET' sin cita path:line → $line" >&2; exit 1
    fi
  done < <(grep -E '^- \[x\]' "$f" || true)
  refs=$(grep -E '^- \[x\]' "$f" | grep -oE '[A-Za-z0-9_./@-]+:[0-9]+(-[0-9]+)?' || true)
  for ref in $refs; do
    path=${ref%%:*} range=${ref#*:}
    start=${range%%-*} end=${range##*-}
    if [ ! -f "$path" ] || [ "$start" -lt 1 ] || [ "$start" -gt "$end" ] || [ "$end" -gt "$(wc -l < "$path")" ]; then
      echo "✗ $f: evidencia rota → $ref" >&2; exit 1
    fi
  done
done

echo "✓ estándares OK"
exit 0
