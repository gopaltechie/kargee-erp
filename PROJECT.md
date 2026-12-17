# PROJECT.md

Project facts for developers and agents. **This file overrides `brain/engineering/` on conflict.**
Written by the `setup-project` skill from `node brain/scripts/detect-project.mjs`, then reviewed by a human.

Agents: while the Codebases or Commands tables below still contain `TODO`, run the `setup-project` skill before any other work.

## Overview

- Name: Kargee ERP
- Purpose: Job-work Knitting ERP (quote, contract, GRN, delivery challan, GST invoice, receipt, reports), a fresh rewrite of a legacy Laravel 5.2 app.
- Layout: one git repo for everything; `api/` and `frontend/` are folders in it, and `brain/` is a submodule.
- Spec: business rules, fields and calculations are in `C:\Users\gopal\my-projects\kargee-rewrite\docs\knitting-workflow.md` (outside this repo; copy into `docs/` before relying on it in CI or for other contributors) <!-- TODO: confirm -->.
  Target schema draft: `docs/schema.draft.sql` in that same folder. Legacy code for reference: `C:\Users\gopal\my-projects\docker\php-apache-mysql-old\public_html\kargeein\erp`.

## Codebases

A ticket's `area` is one of the **Area** values below (or `database`, `devops`). It decides which folder the work
happens in, and **Kind** decides which engineering files to load (area map in `brain/engineering/README.md`).

| Area | Path | Kind | Stack (version) | Stack file | Own git repo |
| --- | --- | --- | --- | --- | --- |
| api | `api/` | backend | NestJS 12 (ESM), TypeORM, PostgreSQL | `brain/engineering/stacks/nestjs.md` | no |
| frontend | `frontend/` | frontend | React 19, Vite 8 | `brain/engineering/stacks/react.md` | no |

Cross-cutting areas: `database` (schema and migrations of the codebase named in Details) and `devops` (CI, containers, infrastructure).

## Commands

Run each command from the codebase's Path. Agents run these exactly; `-` means none. Package manager: pnpm.

| Area | Install | Test | Lint | Type check | Build |
| --- | --- | --- | --- | --- | --- |
| api | `pnpm install` | `pnpm test` (unit), `pnpm test:e2e` | `pnpm lint` | `pnpm exec tsc --noEmit` | `pnpm build` |
| frontend | `pnpm install` | - (no test runner yet) | `pnpm lint` | `pnpm exec tsc -b` | `pnpm build` |

Dev servers: `pnpm start:dev` in `api/` (port 3000, `PORT` env), `pnpm dev` in `frontend/`.
Verified on 2026-12-18 on the fresh scaffold: every command above except the dev servers passed.

## Reference-pattern files

"Do it like this file." Agents read these before writing new code of the same kind.
Engineering files say "Reference pattern in this project: see PROJECT.md": this table is where it points.

The codebases are fresh scaffolds, so only the generated samples exist. They are placeholders, not good patterns.
Replace each row with the first real feature file of that kind (aim for the Customers master).

| Area | Topic | File | Notes |
| --- | --- | --- | --- |
| api | Controller / route | `api/src/app.controller.ts` | Scaffold sample; replace with the first real controller |
| api | Service / use case | `api/src/app.service.ts` | Scaffold sample |
| api | Unit test | `api/src/app.controller.spec.ts` | Vitest, `vi.fn()` not `jest.fn()` |
| api | Integration / e2e test | `api/test/app.e2e-spec.ts` | Vitest + supertest |

## Protected paths

Agents never edit these without explicit approval (`brain/policies/guardrails.md`).

| Path | Why |
| --- | --- |
| `**/.env*` | Secrets |
| `api/src/migrations/**` | Migrations (TypeORM; folder not created yet, confirm the path when it is) <!-- TODO: confirm --> |
| `brain/**` | Pinned submodule; change it through a PR on the agent-instructions repo |

## Overrides

Where this project differs from `brain/engineering/` or `brain/policies/` (never `guardrails.md`). One row per deviation.

| Brain file | Rule | This project does | Why |
| --- | --- | --- | --- |
| `stacks/nestjs.md` | Jest-style tests | Vitest 4 (`vi.fn()`, `vi.mock`) | The NestJS 12 scaffold ships it <!-- TODO: confirm --> |
| `stacks/nestjs.md` | CommonJS-style imports | ESM: relative imports end in `.js`, no `__dirname` (use `import.meta.dirname`) | The scaffold sets `"type": "module"` <!-- TODO: confirm --> |
| `stacks/nestjs.md` | `class-validator` DTOs | Open: NestJS 12 also supports Zod/Standard Schema validation (`StandardSchemaValidationPipe`) | Decide before the first DTO <!-- TODO: confirm --> |
| `engineering/*` | ESLint | oxlint (`pnpm lint`) in both codebases | Scaffold default <!-- TODO: confirm --> |
| `engineering/testing.md` | Frontend tests | None configured yet; add Vitest + Testing Library before the first feature | Scaffold has no runner <!-- TODO: confirm --> |

## Environments and access

- Environments: TODO (local, staging, production)
- Secrets live in: TODO (vault, CI secrets). Agents never read or edit them.
- Branch protection / PR rules: TODO
- Telemetry: the `api/` scaffold wires `@nestjs/observe` (third-party). It sends nothing until `OBSERVE_APP_KEY` is set. Decision 2026-12-18: keep the wiring in place. It stays unlinked; agents never run `npx @nestjs/observe link` or write the keys, and linking is the owner's call.
