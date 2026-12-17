---
name: log-item
description: Turn a chat message or a spreadsheet (Excel/CSV) row into a ticket in work/tickets/. Classifies it as bug, enhancement, requirement or task, fills the template, writes the file and rebuilds the tracker. Missing information sets needs-info with questions. Skips input that is already logged.
---

# log-item

Paths are from the project root. Rules live in the linked files; do not restate them here.

## Input

- A chat message or pasted text, or
- A spreadsheet row (`work/inbox/*.xlsx|csv`, or pasted). For `.xlsx`, export or read it with an available spreadsheet tool; one row = one candidate ticket.

## Steps

1. **Read the rules.** `brain/process/work-items.md` (types, ID, fields) and `brain/process/lifecycle.md` (initial status).
2. **Set the `source`.** `chat:<MMDD>-<n>` for chat, `excel:row-<n>` for a row (add the sheet or file name if there is more than one: `excel:<name>/row-<n>`).
3. **Skip duplicates.** Search `work/tickets/` for `source: <that value>`. If found, report "already logged as <ID>" and do **not** create anything. Also skim open tickets for the same title or symptom; if one matches, mention it and ask before creating another.
4. **Classify** using the rules in `brain/process/work-items.md`: `bug`, `enhancement`, `requirement` or `task`. If two types fit, pick by the order given there and say why in one line.
5. **Get the ID.** `node brain/scripts/build-tracker.mjs --next-id <BUG|ENH|REQ|TASK>`.
6. **Fill the template.** Copy the matching file from `brain/templates/` (`bug.md`, `enhancement.md`, `requirement.md`, `task.md`) to `work/tickets/<ID>.md`.
   - `title`: one line from the input; do not invent detail.
   - `priority`: use what the input says; otherwise `p3`. Never guess `p1`.
   - `area`: an Area from `PROJECT.md` → Codebases (or `database`, `devops`), set only if the input makes it clear: a screen or button → the frontend codebase, an endpoint or error code → the API codebase, prompts or model answers → the AI codebase. Unsure → leave empty and add a question.
   - Remove the template's HTML comment. Add a Work log line: `<date> agent:<name>: created from <source>`.
7. **Check completeness.** The ticket is complete if its type's template sections can be filled from the input (bug: steps, expected, actual; others: clear scope and a testable acceptance criterion).
   - Complete → `status: new` (`draft` for a requirement).
   - Anything missing → `status: needs-info`, and list each question under **Open questions** in Details. Ask only what you cannot infer; at most 5 questions.
8. **Write the file.** Never assign it to anyone.
9. **Rebuild the tracker.** `node brain/scripts/build-tracker.mjs`. Fix any error it reports before continuing.
10. **Report.** One line per ticket: ID, type, title, status, and the open questions if any. For a batch of rows, also list skipped rows with the reason.

## Never

- Set `ready`, `approved` or `done` ([brain/policies/guardrails.md](../../policies/guardrails.md)).
- Edit an existing ticket, other than the tracker rebuild.
- Delete or move files in `work/inbox/`.
