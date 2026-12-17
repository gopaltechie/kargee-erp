# PROJECT.md

Project facts for developers and agents. **This file overrides `brain/engineering/` on conflict.**
Written by the `setup-project` skill from `node brain/scripts/detect-project.mjs`, then reviewed by a human.

Agents: while the Codebases or Commands tables below still contain `TODO`, run the `setup-project` skill before any other work.

## Overview

- Name: TODO
- Purpose: TODO (one sentence)
- Layout: TODO (one git repo for everything, or one git repo per codebase folder)

## Codebases

A ticket's `area` is one of the **Area** values below (or `database`, `devops`). It decides which folder the work
happens in, and **Kind** decides which engineering files to load (area map in `brain/engineering/README.md`).

| Area | Path | Kind | Stack (version) | Stack file | Own git repo |
| --- | --- | --- | --- | --- | --- |
| TODO | `TODO/` | backend \| frontend \| ai \| other | TODO | `brain/engineering/stacks/TODO.md` or none | no |

Cross-cutting areas: `database` (schema and migrations of the codebase named in Details) and `devops` (CI, containers, infrastructure).

## Commands

Run each command from the codebase's Path. Agents run these exactly; `-` means none.

| Area | Install | Test | Lint | Type check | Build |
| --- | --- | --- | --- | --- | --- |
| TODO | TODO | TODO | TODO | TODO | TODO |

## Reference-pattern files

"Do it like this file." Agents read these before writing new code of the same kind.
Engineering files say "Reference pattern in this project: see PROJECT.md": this table is where it points.

| Area | Topic | File | Notes |
| --- | --- | --- | --- |
| TODO | Controller / route | TODO | |
| TODO | Service / use case | TODO | |
| TODO | DTO / validation | TODO | |
| TODO | UI component | TODO | |
| TODO | API client / data layer | TODO | |
| TODO | Unit test | TODO | |
| TODO | Integration / e2e test | TODO | |

## Protected paths

Agents never edit these without explicit approval (`brain/policies/guardrails.md`).

| Path | Why |
| --- | --- |
| `**/.env*` | Secrets |
| TODO (migrations folder) | Migrations |

## Overrides

Where this project differs from `brain/engineering/` or `brain/policies/` (never `guardrails.md`). One row per deviation.

| Brain file | Rule | This project does | Why |
| --- | --- | --- | --- |
| None yet | | | |

## Environments and access

- Environments: TODO (local, staging, production)
- Secrets live in: TODO (vault, CI secrets). Agents never read or edit them.
- Branch protection / PR rules: TODO
