# AGENTS.md

## Agent skills

### Issue tracker

Issues and specs live as local markdown files under `.scratch/<feature>/`. See `docs/agents/issue-tracker.md`.

### Triage labels

Five canonical triage roles, each label string equal to its name. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context — one `CONTEXT.md` + `docs/adr/` at the repo root. See `docs/agents/domain.md`.

### Testing the app

To see or test a screen, open it in testing mode instead of filling in data by hand: `pnpm dev` and `/?test=demo`. Fixed data, a clock you control and no account. Links, scenarios and headless runs (`pnpm sim`): `docs/testing-mode.md`. A new module adds its data to the `demo` scenario.

pnpm only (never npx); format with oxfmt (`pnpm format`).

UI work: read `docs/design-system.md` and `docs/ui-principles.md` first.

**UI copy: the control explains itself.** Start each screen with only a title, placeholders and button labels. Before showing any UI (prototypes included), delete every other string one by one; restore it only if without it the user makes a mistake or loses something (rule 6 of `docs/ui-principles.md`). State each fact once: a spinner, check or placeholder already counts as saying it.

Reviewing a diff: apply `docs/coding-standards.md`.

## Git flow

GitHub flow with one permanent branch: local work happens on `dev`, and `main` changes only through a PR with green CI (enforced by rulesets, no bypass).

- Before starting: `git pull origin main` on `dev`, since other branches also merge into `main`.
- To ship: push `dev`, open a PR to `main`, merge with `gh pr merge --merge`.
- `dev` outlives every PR: keep it after merging.

## Done

A ticket is done only when every acceptance checkbox carries evidence: `- [x] … — MET path:line`. One line per claim in the checkbox.

- `PARTIAL` or `DRIFTED` → ticket stays open; say why under `## Comments`.
- All `MET` → set `Status: resolved`.
- Merged ≠ done. Green tests ≠ done.
- Review each ticket's diff against its own checkboxes, not the whole spec at once.
- When two pieces must agree (preview vs apply, card vs list), that is a checkbox with its own test.
