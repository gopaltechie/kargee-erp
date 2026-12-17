---
name: refine-item
description: Refine a requirement ticket into a spec (work/specs/<REQ-ID>.md) and a set of child TASK tickets in draft status. Lists open questions instead of guessing. Never approves the requirement.
---

# refine-item

Paths are from the project root. Input: a requirement ID (`REQ-...`).

## Steps

1. **Load context.** Read `work/tickets/<REQ-ID>.md`, `brain/process/lifecycle.md` (requirement lifecycle), `brain/process/ownership.md`, and `PROJECT.md` (stack, modules, reference patterns).
2. **Check you may act.** The type must be `requirement`, status `draft` or `refining`, and `assignee` empty or yours. Otherwise stop and say why ([brain/policies/guardrails.md](../../policies/guardrails.md)).
3. **Set `status: refining`** and add a Work log line.
4. **Understand the codebase.** Read only what is needed: the modules named in `PROJECT.md` and the reference-pattern files. Load `brain/engineering/README.md` and the files for the areas the work touches.
5. **Write the spec.** Copy `brain/templates/spec.md` to `work/specs/<REQ-ID>.md` and fill every section. Prefer the project's reference patterns; note any deviation. Keep it short. Link it from the requirement's Details.
6. **Split into tasks.** One task per PR, each independently testable, with one `area`. Order by dependency. For each, copy `brain/templates/task.md` to `work/tickets/<ID>.md` (IDs from `node brain/scripts/build-tracker.mjs --next-id TASK`, run again per ticket) with:
   - `status: draft`, `parent: <REQ-ID>`, `priority` copied from the requirement, `assignee` empty, `area` set, `source: <REQ-ID>`;
   - a Summary, concrete steps, a testable acceptance criterion, and `Depends on:`.
   - Tasks that need a migration, secrets or infrastructure say so in Details so a human sees it early.
7. **Record questions.** Anything that blocks a sound split goes under **Open questions** in the requirement and in the spec's Risks section. Do not invent answers. If questions block the split, write the spec as far as possible, create no tasks, and say so.
8. **Update the requirement.** List child task IDs in Details; add a Work log line. Status stays `refining`.
9. **Rebuild the tracker.** `node brain/scripts/build-tracker.mjs`.
10. **Report.** Spec path, task IDs with one-line summaries, open questions, and what a human must do next: review, answer questions, set the requirement `approved`, then promote tasks `draft` → `ready`.

## Never

- Set the requirement `approved` or `done`, or any task `ready` ([brain/process/lifecycle.md](../../process/lifecycle.md)).
- Edit tickets assigned to a human, or tasks that already moved past `draft`.
- Start implementing.
