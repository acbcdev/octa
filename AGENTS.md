# AGENTS.md

## Agent skills

### Issue tracker

Issues and specs live as local markdown files under `.scratch/<feature>/`. See `docs/agents/issue-tracker.md`.

### Triage labels

Five canonical triage roles, each label string equal to its name. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context — one `CONTEXT.md` + `docs/adr/` at the repo root. See `docs/agents/domain.md`.

pnpm only (never npx); format with oxfmt (`pnpm format`).

**GitHub Flow.** Create a branch from an up-to-date `main` before the first commit. `main` changes only through a PR with `check`, `mcp` and `android` green; the GitHub ruleset `protect-main` rejects direct pushes.

UI work: read `docs/design-system.md` and `docs/ui-principles.md` first.

**UI copy: the control explains itself.** Start each screen with only a title, placeholders and button labels. Before showing any UI (prototypes included), delete every other string one by one; restore it only if without it the user makes a mistake or loses something (rule 6 of `docs/ui-principles.md`). State each fact once: a spinner, check or placeholder already counts as saying it.

Reviewing a diff: apply `docs/coding-standards.md`.

## Done

A ticket is done only when every acceptance checkbox carries evidence: `- [x] … — MET path:line`. One line per claim in the checkbox.

- `PARTIAL` or `DRIFTED` → ticket stays open; say why under `## Comments`.
- All `MET` → set `Status: resolved`.
- Merged ≠ done. Green tests ≠ done.
- Review each ticket's diff against its own checkboxes, not the whole spec at once.
- When two pieces must agree (preview vs apply, card vs list), that is a checkbox with its own test.
