---
name: pick-item
description: Pick the highest-priority ticket that is ready and unassigned, and claim it by setting the assignee to this agent. Use before work-item when no ticket ID was given.
---

# pick-item

Paths are from the project root. Optional input: an area filter (for example `backend`).

## Steps

1. **Read the rules.** `brain/process/ownership.md` (assignee values, claiming) and `brain/policies/guardrails.md`.
2. **Rebuild and read the tracker.** `node brain/scripts/build-tracker.mjs`, then read `work/tracker.md`.
3. **Filter candidates.** Keep rows with:
   - `status: ready`, and `assignee` empty;
   - `type` of `bug`, `enhancement` or `task` (requirements are refined, not picked);
   - matching `area`, if a filter was given (open the ticket to see it).
4. **Rank.** Lowest priority number first (`p1` before `p2`). Among equals, bugs before others, then the lowest ID.
5. **Verify the top candidate.** Open the ticket. It must have a clear Summary, acceptance criteria and an `area`. If its `Depends on:` lists tickets that are not `done`, skip to the next. If it is unclear, do not fix it; skip it and mention it in the report.
6. **Claim it.** Set `assignee: agent:<your-name>`. Leave `status: ready`. Append a Work log line: `<date> agent:<name>: picked`.
7. **Rebuild the tracker.** `node brain/scripts/build-tracker.mjs`.
8. **Report.** The ID, title, priority, area, and the next step: run `work-item <ID>`. If nothing qualified, say so and list why the closest candidates were skipped.

## Never

- Pick a ticket with an assignee, or any status other than `ready`.
- Change a ticket assigned to someone else, or set more than one ticket to yourself at once.
- Change `status` (starting work is [work-item](../work-item/SKILL.md)).
