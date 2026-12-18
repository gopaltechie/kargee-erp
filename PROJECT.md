# PROJECT.md

Project facts for developers and agents. **This file overrides `brain/engineering/` on conflict.**
Written by the `setup-project` skill from `node brain/scripts/detect-project.mjs`, then reviewed by a human.

Agents: while the Codebases or Commands tables below still contain `TODO`, run the `setup-project` skill before any other work.

## Overview

- Name: Kargee ERP
- Purpose: Job-work Knitting ERP (quote, contract, GRN, delivery challan, GST invoice, receipt, reports), a fresh rewrite of a legacy Laravel 5.2 app.
- Decision 2026-12-18 (not an override of guardrails): the owner told the agent to proceed with the full first implementation without waiting for approvals. The two initial migrations in `api/src/migrations/` were written under that instruction. Any later new or changed migration needs explicit approval again.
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

API database commands (run in `api/`; PostgreSQL 17 in Docker, bound to `127.0.0.1`):

| Command | What it does |
| --- | --- |
| `pnpm db:up` / `pnpm db:down` | Start / stop the local PostgreSQL container (`docker-compose.yml`, throwaway dev credentials) |
| `pnpm migrate` | Apply pending migrations (`dist/cli/migrate.js`; run `pnpm build` first). Migrations are a release step, never run at app boot |
| `pnpm admin:create` | Create or reset the first administrator from `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `ADMIN_NAME` in the environment. No password is stored in the repo |

`pnpm test:e2e` needs the container up. It creates a separate `kargee_test` database and applies the migrations itself.
Required environment: `DB_HOST`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `JWT_SECRET` (32+ characters); the rest has defaults (see `api/src/config/env.validation.ts`). There is deliberately no `.env.example` (the `**/.env*` rule protects that pattern).
Last verified 2026-12-18: api lint, `tsc --noEmit`, `pnpm build`, unit and e2e tests all pass; frontend lint, `tsc -b` and build pass.

## Reference-pattern files

"Do it like this file." Agents read these before writing new code of the same kind.
Engineering files say "Reference pattern in this project: see PROJECT.md": this table is where it points.

| Area | Topic | File | Notes |
| --- | --- | --- | --- |
| api | Simple master (controller, DTO, service) | `api/src/masters/customers/` | Parameterised SQL, 409 on duplicate or in-use, 422 per-field errors |
| api | Document with lines, totals and numbering | `api/src/documents/quotes.ts` | Number allocated inside the save transaction; lines replaced wholesale |
| api | Money and weights | `api/src/documents/decimal.ts`, `invoice-calc.ts` | Exact scaled integers, half-up; the server always recomputes |
| api | Permission-gated route | `api/src/numbering/numbering.controller.ts` | `@CheckAbility(action, subject)`; routes without one are denied |
| api | Unit test | `api/src/documents/invoice-calc.spec.ts` | Vitest, `vi.fn()` not `jest.fn()` |
| api | Integration / e2e test | `api/test/documents.e2e-spec.ts` | Vitest + supertest on real PostgreSQL |

## Protected paths

Agents never edit these without explicit approval (`brain/policies/guardrails.md`).

| Path | Why |
| --- | --- |
| `**/.env*` | Secrets |
| `api/src/migrations/**` | Migrations (hand-written TypeORM migrations, registered in `index.ts`) |
| `brain/**` | Pinned submodule; change it through a PR on the agent-instructions repo |

## Overrides

Where this project differs from `brain/engineering/` or `brain/policies/` (never `guardrails.md`). One row per deviation.

| Brain file | Rule | This project does | Why |
| --- | --- | --- | --- |
| `stacks/nestjs.md` | Jest-style tests | Vitest 4 (`vi.fn()`, `vi.mock`) | The NestJS 12 scaffold ships it <!-- TODO: confirm --> |
| `stacks/nestjs.md` | CommonJS-style imports | ESM: relative imports end in `.js`, no `__dirname` (use `import.meta.dirname`) | The scaffold sets `"type": "module"` <!-- TODO: confirm --> |
| `stacks/nestjs.md` | `class-validator` DTOs | `class-validator` with a global `ValidationPipe` (422 problem-details per field) | Decided 2026-12-18; it is what the brain specifies |
| `stacks/nestjs.md` | Passport-based JWT | `@nestjs/jwt` with our own global guards (no Passport), HS256, rotating hashed refresh tokens, CASL rules in the DB | Fewer moving parts; same behaviour the brain describes |
| `stacks/nestjs.md` | TypeORM entities and repositories | Entities only for auth; masters and documents use parameterised SQL through `DataSource` | Documents need aggregates, derived balances and row locks; the schema comes from hand-written migrations || `engineering/*` | ESLint | oxlint (`pnpm lint`) in both codebases | Scaffold default <!-- TODO: confirm --> |
| `engineering/testing.md` | Frontend tests | None configured yet; add Vitest + Testing Library before the first feature | Scaffold has no runner <!-- TODO: confirm --> |

## Environments and access

- Environments: TODO (local, staging, production)
- Secrets live in: TODO (vault, CI secrets). Agents never read or edit them.
- Branch protection / PR rules: TODO
- Telemetry: the `api/` scaffold wires `@nestjs/observe` (third-party). It sends nothing until `OBSERVE_APP_KEY` is set. Decision 2026-12-18: keep the wiring in place. It stays unlinked; agents never run `npx @nestjs/observe link` or write the keys, and linking is the owner's call.
