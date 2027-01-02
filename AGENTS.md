# Repository Guidelines

## Project Structure & Module Organization

PaperDrill is a Bun/TypeScript monorepo with a root `package.json` defining workspaces for `apps/*`, `packages/*`, and `benchmarks`.

- `packages/engine/`: pure, synchronous `@paperdrill/engine` matching module (order book, balances, orders, trades, in-process events). No database, Redis, network, or env config. `docs/engine.mdx` documents the module layout and API.
- `apps/api/`: Express REST/WebSocket API that hosts the engine in-process, guest sessions, Prisma/Postgres persistence, tickers, and candles. Prisma schema, migrations, and seed live in `prisma/`; generated client is written to `generated/`.
- `apps/web/`: React 19 / Tailwind 4 SPA; static assets live in `public/` and the Bun build script is `build.ts`.
- `benchmarks/`: engine, HTTP, and WebSocket load suite using a disposable `paperdrill_bench` database.
- `docs/`: Mintlify documentation source and site configuration (legacy content from the previous platform; verify against `apps/api/src` before relying on it).
- `compose.yml` / `Makefile`: local infrastructure (Postgres only in Compose; Bun runs the app natively).

Keep engine unit tests in `packages/engine/tests/` and API unit/integration tests in `apps/api/tests/` (integration tests in `apps/api/tests/integration/`).

## Build, Test, and Development Commands

Run `bun install` from the root after changing dependencies. Common commands:

- `bun run dev` / `bun run dev:api` / `bun run dev:web`: run the API and web dev servers locally.
- `bun run build`: build all workspaces.
- `bun run test`: run engine and API unit tests (no database required).
- `bun run test:integration`: run API + Postgres integration tests (requires Postgres).
- `bun run bench`: run benchmarks (requires Postgres).
- `bun run db:generate` / `bun run db:migrate` / `bun run db:seed`: Prisma client, migrations, and market seed.
- `docker compose up -d` / `docker compose down`: start / stop the Postgres container.
- `make setup`: install deps, start Postgres, generate/migrate/seed, and start both dev servers.
- `make test`: run unit and integration tests.

Copy `.env.example` to `.env` and set `GUEST_SECRET`; all root scripts load this single file. `PORT` is the API port, `WEB_PORT` is the web dev server port, and `DATABASE_URL` is required by the API config.

For documentation work, run `mint dev`, `mint validate`, and `mint broken-links` from `docs/`.

## Coding Style & Naming Conventions

Follow existing TypeScript style: tabs, double quotes, semicolons, ESM imports, and trailing commas in multiline constructs. Use `camelCase` for variables/functions, `PascalCase` for components and types, and established kebab-case filenames (for example, `decimal-input.tsx`). No repository-wide formatter or linter is configured, so match adjacent code.

The engine uses singular module namespaces (`engine.market`, `engine.balance`, `engine.order`, `engine.book`, `engine.trade`, `engine.event`) and `bigint` for all money and quantity values.

## Testing Guidelines

Tests use `bun:test` and `*.test.ts` filenames. Add unit coverage for local logic and integration coverage for Postgres-backed API behavior. There is no stated coverage threshold; regressions should include a test that fails without the fix. Run `bun run test` and `bun run test:integration` before submitting service-wide changes.

## Commit & Pull Request Guidelines

Use Conventional Commit prefixes: `feat:`, `fix:`, `docs:`, `ci:`, or a scope such as `fix(engine):`. Keep commits focused. Pull requests should explain the change, identify affected packages, link issues, list verification commands, and include screenshots for visible web UI work. Call out migrations, environment changes, and engine API or snapshot compatibility concerns.

## Security & Configuration

Never commit `.env*`, generated Prisma clients (`apps/api/generated/`), engine snapshots, build output, or secrets. Do not add fallback production credentials. Preserve the established API error envelope and use `bigintReplacer` for BigInt values crossing JSON boundaries. The guest cookie is signed with `GUEST_SECRET` and must be set to a long random value outside local development.
