# Contributing to PaperDrill

Thanks for your interest in PaperDrill. Contributions to the matching engine, API, web app, docs, and benchmarks are welcome.

## Local setup

Requires [Bun](https://bun.sh) 1.3+ and Docker for PostgreSQL.

```sh
cp .env.example .env
bun install
bun run db:generate
docker compose up -d db
bun run db:migrate
bun run db:seed
```

Run the API and web dev servers in separate terminals:

```sh
bun run dev:api   # http://localhost:8000
PORT=3000 bun run dev:web  # http://localhost:3000
```

For the full Docker Compose stack, use `make setup`, `make up`, and `make logs-api`.

## Before opening a PR

- Run `bun run test` (set the env vars from `.env.example`, or export them in your shell).
- Run `bun run test:integration` against a local PostgreSQL instance for API or persistence changes.
- Run `bun run build` to verify both the API and web bundles.
- Add or update tests when you fix a bug or change behavior.

## Style and conventions

- TypeScript with tabs, double quotes, semicolons, ESM imports, and trailing commas in multiline constructs.
- `camelCase` for variables and functions, `PascalCase` for components and types, kebab-case filenames.
- `@paperdrill/engine` uses `bigint` for all money and quantity values and exposes singular namespaces (`engine.market`, `engine.book`, `engine.order`, `engine.trade`, `engine.balance`, `engine.event`).
- Keep the engine free of database, network, and environment dependencies.
- Use `bigintReplacer` for BigInt values crossing JSON boundaries in the API.
- Never commit `.env*`, generated Prisma clients (`apps/api/generated/`), build output, or secrets.

## Commits and pull requests

Use conventional commit prefixes such as `feat:`, `fix:`, `docs:`, `ci:`, or a scope like `fix(engine):`. In your PR, describe the change, list the affected packages and verification commands, and note any migrations, environment changes, or engine API compatibility concerns. Include screenshots for visible web UI changes.

## Reporting issues

Use the bug report template with reproduction steps, expected behavior, and the affected package. For security issues, contact `security@paperdrill.dev` instead of opening a public issue.
