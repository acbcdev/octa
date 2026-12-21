# AGENTS.md

## Agent skills

### Issue tracker

Issues and specs live as local markdown files under `.scratch/<feature>/`. See `docs/agents/issue-tracker.md`.

### Triage labels

Five canonical triage roles, each label string equal to its name. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context — one `CONTEXT.md` + `docs/adr/` at the repo root. See `docs/agents/domain.md`.

pnpm only (never npx); format with oxfmt (`pnpm format`).

UI work: read `docs/design-system.md` and `docs/ui-principles.md` first.

Reviewing a diff: apply `docs/coding-standards.md`.

## Done

A ticket is done only when every acceptance checkbox carries evidence: `- [x] … — MET path:line`. One line per claim in the checkbox.

- `PARTIAL` or `DRIFTED` → ticket stays open; say why under `## Comments`.
- All `MET` → set `Status: resolved`.
- Merged ≠ done. Green tests ≠ done.
- Review each ticket's diff against its own checkboxes, not the whole spec at once.
- When two pieces must agree (preview vs apply, card vs list), that is a checkbox with its own test.
