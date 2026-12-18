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
| frontend | `frontend/` | frontend | React 19, Vite 8, Tailwind 4, shadcn/ui (Radix) | `brain/engineering/stacks/react.md` | no |

Cross-cutting areas: `database` (schema and migrations of the codebase named in Details) and `devops` (CI, containers, infrastructure).

## Commands

Run each command from the codebase's Path. Agents run these exactly; `-` means none. Package manager: pnpm.

| Area | Install | Test | Lint | Type check | Build |
| --- | --- | --- | --- | --- | --- |
| api | `pnpm install` | `pnpm test` (unit), `pnpm test:e2e` | `pnpm lint` | `pnpm exec tsc --noEmit` | `pnpm build` |
| frontend | `pnpm install` | `pnpm test` (Vitest, Testing Library, MSW) | `pnpm lint` | `pnpm exec tsc -b` | `pnpm build` |

Dev servers: `pnpm start:dev` in `api/` (port 3000, `PORT` env), `pnpm dev` in `frontend/` (port 5173). The dev server proxies `/v1` to the API (`VITE_DEV_API`, default `http://127.0.0.1:3000`), so there is no CORS to configure; in production a reverse proxy does the same. `VITE_API_URL` overrides the API base (default `/v1`).

API database commands (run in `api/`; PostgreSQL 17 in Docker, bound to `127.0.0.1`):

| Command | What it does |
| --- | --- |
| `pnpm db:up` / `pnpm db:down` | Start / stop the local PostgreSQL container (`docker-compose.yml`, throwaway dev credentials) |
| `pnpm migrate` | Apply pending migrations (`dist/cli/migrate.js`; run `pnpm build` first). Migrations are a release step, never run at app boot |
| `pnpm admin:create` | Create or reset the first administrator from `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `ADMIN_NAME` in the environment. No password is stored in the repo |

`pnpm test:e2e` needs the container up. It creates a separate `kargee_test` database and applies the migrations itself.
Required environment: `DB_HOST`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `JWT_SECRET` (32+ characters); the rest has defaults (see `api/src/config/env.validation.ts`). There is deliberately no `.env.example` (the `**/.env*` rule protects that pattern).
After `pnpm build` in `api/`, boot `node dist/main.js` once: the Swagger CLI plugin only runs in the Nest build, so a DTO it cannot describe (for example an inline `Array<{...}>`) stops startup there and the Vitest suites never see it. Give such shapes a named class or an explicit `@ApiProperty`.
Last verified 2026-12-18: api lint, `tsc --noEmit`, `pnpm build`, unit (75) and e2e (113) tests all pass; frontend lint, `tsc -b`, tests (33) and build pass; a browser smoke test against the real API covered sign-in, invoice from a challan, a partial receipt and the outstanding report.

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
| frontend | shadcn/ui components | `frontend/src/components/ui/` (CLI-generated, project-owned), `components.json` | Add with `pnpm dlx shadcn@latest add <name>`; edit in place. Our adaptations: 40 px controls (32 px on desktop), `success`/`warning`/`danger` Badge and Alert variants, no sidebar cookie, `NativeSelect` is full width |
| frontend | Enterprise look (tokens, density) | `frontend/src/index.css` | Cool-grey canvas, white work surfaces, corporate blue actions, navy sidebar in both themes; 14 px base text, 6 px radius; controls are 32 px high from 1024 px up and 40 px below it (touch). Documents use a titled `Panel` ("Details", then lines) and a sticky action bar (`ui/EditorFrame.tsx`); tables are dense with striped rows |
| frontend | UI kit over shadcn | `frontend/src/ui/` (`Field.tsx`, `Panel.tsx`, `DataTable.tsx`, `Notice.tsx`, `ConfirmDialog.tsx`, `StatusBadge.tsx`, `Tile.tsx`) | Pages use these, not raw HTML; they compose the shadcn components |
| frontend | List screen | `frontend/src/ui/ListPage.tsx`, `features/customers/CustomerPages.tsx` | Search, filters in the URL, paging, delete confirm; permission checks with `<Can>` / `useCan` |
| frontend | Document form with lines | `frontend/src/features/documents/InvoicePages.tsx` | `useEditor` (load, save, server field errors), `LinesEditor`, live totals from `lib/money.ts`, warnings, cancel |
| frontend | App shell, menu, routes | `frontend/src/layout/AppLayout.tsx`, `layout/nav.ts`, `routes.tsx` | shadcn `Sidebar` (icon rail on desktop, `Sheet` drawer below 1024 px); the menu and the route guards use the same permission checks |
| frontend | API client and auth | `frontend/src/lib/api.ts`, `auth/AuthProvider.tsx` | Access token in memory, refresh then retry once on 401 |
| frontend | Component test | `frontend/src/features/documents/ReceiptPages.test.tsx` | Real routes and providers through `test/render.tsx`; MSW handlers per test |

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
| `stacks/nestjs.md` | TypeORM entities and repositories | Entities only for auth; masters and documents use parameterised SQL through `DataSource` | Documents need aggregates, derived balances and row locks; the schema comes from hand-written migrations |
| `engineering/*` | ESLint | oxlint (`pnpm lint`) in both codebases | Scaffold default <!-- TODO: confirm --> |
| `stacks/react.md` | Refresh-token transport (left open by the brain) | The refresh token is kept in `sessionStorage` and sent in the request body; the access token stays in memory | The API returns the refresh token in the response body, not a cookie; `sessionStorage` survives a reload but not closing the tab. A cookie transport would need API changes <!-- TODO: confirm --> |
| `stacks/react.md` | UI components | shadcn/ui as the brain now says (brain branch `docs/shadcn-ui-default`, not yet merged). `oxlint` is relaxed for `src/components/ui/**` and `src/hooks/**` (generated code: fast-refresh, purity and set-state-in-effect warnings) | Decided 2026-12-18; vendor-style files are edited only for the adaptations listed in the reference table |
| `stacks/react.md` | Forms | Controlled inputs with a small `useEditor` hook; server messages shown next to fields | The server is the only validator that counts; no client schema to keep in step <!-- TODO: confirm --> |

## Environments and access

- Environments: TODO (local, staging, production)
- Secrets live in: TODO (vault, CI secrets). Agents never read or edit them.
- Branch protection / PR rules: TODO
- Telemetry: the `api/` scaffold wires `@nestjs/observe` (third-party). It sends nothing until `OBSERVE_APP_KEY` is set. Decision 2026-12-18: keep the wiring in place. It stays unlinked; agents never run `npx @nestjs/observe link` or write the keys, and linking is the owner's call.
