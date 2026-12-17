# Agent instructions for this project

Read in this order. Tools without `@` imports (Codex and others) must open each file; Claude Code gets the brain through `CLAUDE.md`.

1. `brain/AGENTS.md`: shared process, guardrails and skills (git submodule, pinned tag). Do not edit it here.
2. `PROJECT.md`: this project's codebases, stacks, commands, reference-pattern files and overrides.
   **If `PROJECT.md` is missing or its Codebases or Commands tables still contain `TODO`, run the `setup-project`
   skill first**, before any other task. Do not guess the structure.
   **`PROJECT.md` overrides `brain/engineering/` on conflict.** `brain/policies/guardrails.md` is never overridden.
3. `brain/INDEX.md`: which brain files to read for the task at hand.

## This project

- Tickets live in `work/tickets/`; the generated index is `work/tracker.md` (never hand-edit).
- Rebuild the tracker: `node brain/scripts/build-tracker.mjs`.
- Skills: `setup-project`, `log-item`, `refine-item`, `pick-item`, `work-item` (linked into `.claude/skills/`).
- A ticket's `area` names a codebase from `PROJECT.md`; work, commands and git happen inside that codebase's folder.

## Project-specific rules

<!-- Add rules that apply only to this project. Prefer putting stack and pattern choices in PROJECT.md. -->

- **No tickets during the build.** Do not log tickets (`log-item`, `refine-item`) while the first full implementation is built; work from the spec instead.
  Tickets start at QA and support, after the full implementation (decided 2026-12-18). Guardrails in `brain/policies/guardrails.md` still apply in full.
