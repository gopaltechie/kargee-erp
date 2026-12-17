---
name: work-item
description: Implement a ticket assigned to this agent. Loads engineering standards by the ticket's area and the stack in PROJECT.md, implements and tests the change, appends to the work log, sets the ticket to in-review and rebuilds the tracker. Stops and sets blocked after 2 failed test runs.
---

# work-item

Paths are from the project root. Input: a ticket ID (from [pick-item](../pick-item/SKILL.md) or given by a human).

## Steps

1. **Read the limits.** `brain/policies/guardrails.md`. They apply to every step below.
2. **Check ownership.** Open `work/tickets/<ID>.md`. `assignee` must be `agent:<you>` and `status` `ready` or `in-progress`. If it is assigned to anyone else, or `needs-info`/`blocked`, stop and report ([brain/process/ownership.md](../../process/ownership.md)).
3. **Understand the ticket.** Read Summary, Details and Acceptance criteria. If anything is ambiguous, add the questions under **Open questions** in Details, set `blocked`, report, and stop. Do not guess.
4. **Find the codebase.** Look up the ticket's `area` in `PROJECT.md` → Codebases: Path, Kind, stack, own git repo. All code changes and commands happen in that Path. A list of areas means one Path each. No matching row, or `PROJECT.md` still has TODOs: run `setup-project` first.
5. **Start.** Set `status: in-progress`; append a Work log line. Stay on the branch that is checked out (in the codebase's own repo if it has one, otherwise the project repo); note its name in the Work log. Do **not** create or switch branches unless the human asked; then propose the name and wait for confirmation. If the current branch is `main`, protected, or a detached HEAD, stop and ask which branch to use (`brain/policies/branching.md`).
6. **Load standards.**
   - Read `PROJECT.md`: the codebase row, its commands, reference-pattern files, protected paths, overrides.
   - Read `brain/engineering/README.md`, then the files its area map lists for the codebase's Kind (this always includes `testing.md` and `security.md`).
   - Before editing, record a test baseline as described in `brain/engineering/testing.md`.
   - Read the stack file named in the codebase row (`brain/engineering/stacks/`).
   - Read the reference-pattern files `PROJECT.md` lists for this kind of change. `PROJECT.md` wins over `brain/engineering/` on conflict.
7. **Check for approval-gated work.** If the change needs a migration, touches a Protected path in `PROJECT.md`, or touches secrets/config with secrets, stop and ask for approval naming the exact file and change ([brain/policies/guardrails.md](../../policies/guardrails.md)).
8. **Implement** only what the acceptance criteria require. Follow the reference patterns. Make small commits per `brain/policies/commits.md`.
9. **Test.** Add or update tests for each acceptance criterion (bugs: a regression test that fails without the fix). Run the codebase's test, lint and type-check commands from `PROJECT.md` → Commands, inside its Path.
   - **Failed twice on the same problem?** Stop. Set `status: blocked`. Add a Work log note: command, trimmed output, what you tried, best guess. Rebuild the tracker. Report. Do not try a third time.
10. **Check done criteria.** Walk the "Ready for review" list in `brain/process/done.md`. Note anything unverified.
11. **Log and hand off.** Append Work log lines: what changed, files, how it was tested, anything left out. Set `status: in-review`. Push the current branch and open a PR only if none is open for it, per `brain/policies/branching.md` (never push to `main`, never merge).
12. **Rebuild the tracker.** `node brain/scripts/build-tracker.mjs`.
13. **Report.** Ticket ID, PR link, test results (including failures or skipped checks), and what the reviewer should look at.

## Never

- Set `done`, merge, or push to `main`.
- Create, switch or delete branches unless a human asked for it.
- Edit migrations or secrets without approval.
- Expand scope; file a new ticket instead (use [log-item](../log-item/SKILL.md)).
