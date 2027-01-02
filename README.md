<div align="center">
  <h1>PaperDrill</h1>
  <p><strong>A trading simulator powered by a real matching engine.</strong></p>

  <p>
	  
[![Tests](https://github.com/hars-21/paperdrill/actions/workflows/test.yml/badge.svg)](https://github.com/hars-21/paperdrill/actions/workflows/test.yml)
![Bun](https://img.shields.io/badge/runtime-Bun-000000?logo=bun&logoColor=white)
![TypeScript](https://img.shields.io/badge/language-TypeScript-3178c6?logo=typescript&logoColor=white)
[![License: Apache 2.0](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](https://github.com/hars-21/paperdrill/blob/main/LICENSE)

  </p>
</div>

PaperDrill is a self-hostable trading simulator with an in-process, price-time priority order matching engine. Trade through the web app or the REST/WebSocket API with simulated funds, no sign-up, and no external message broker.

## Features

- **Real matching engine** — `@paperdrill/engine` is a pure, synchronous price-time priority engine with `bigint` money math and isolated instances.
- **Guest trading** — a demo account is created automatically via a signed HTTP-only cookie; no passwords or API keys.
- **Live market data** — order book depth, trades, tickers, and candles over REST and WebSocket.
- **Postgres persistence** — users, markets, orders, fills, and balances are saved and restored on boot.
- **Built-in liquidity** — starter orders are seeded at startup so every book is immediately tradable.
- **Benchmarks included** — engine, HTTP, and WebSocket load scenarios.

## Architecture

```text
apps/web (React SPA)
      │  REST + WebSocket
      ▼
apps/api (Express API, guest auth, persistence, tickers, candles)
      │  in-process call
      ▼
packages/engine (@paperdrill/engine: order book, matching, balances, events)
      │
      ▼
PostgreSQL (users, markets, orders, fills, balances)
```

| Package           | Responsibility                                                                |
| ----------------- | ----------------------------------------------------------------------------- |
| `packages/engine` | Pure matching engine: order book, balances, order lifecycle, trades, events   |
| `apps/api`        | Express REST/WebSocket API, guest sessions, Postgres persistence, market data |
| `apps/web`        | React 19 / Tailwind 4 SPA for trading and market views                        |
| `benchmarks`      | Engine, HTTP, and WebSocket performance suite                                 |

The engine runs inside the API process. Postgres is the only external runtime dependency; there is no Redis, worker, market-maker, or nginx in this architecture.

## Quick start

Requires [Bun](https://bun.sh) 1.3+ and Docker (for Postgres only).

```sh
cp .env.example .env   # set GUEST_SECRET
make setup             # installs deps, starts Postgres, generates/migrates/seeds, then starts both dev servers
```

- API (REST + WebSocket): `http://localhost:8000` (REST under `/v1`, `/health` for status)
- Web app: `http://localhost:3000`

`make setup` ends by running `bun run dev`, so it stays in the foreground. To run the steps yourself (or start the dev servers in separate terminals):

```sh
docker compose up -d --wait
bun install
bun run db:generate
bun run db:migrate
bun run db:seed
bun run dev            # or: bun run dev:api  and  bun run dev:web
```

All scripts read the single root `.env` (`PORT=8000` for the API, `WEB_PORT=3000` for the web dev server).

## Using the engine directly

`@paperdrill/engine` has no database, network, or environment dependencies:

```ts
import { createEngine } from "@paperdrill/engine";

const engine = createEngine({
	markets: [
		{
			symbol: "BTC_USD",
			baseAsset: "BTC",
			quoteAsset: "USD",
			pricePrecision: 2,
			qtyPrecision: 4,
		},
	],
	recentTradesLimit: 500,
});

engine.balance.deposit("alice", "USD", 1_000_000n);

engine.order.place({
	id: "order-1",
	userId: "alice",
	type: "LIMIT",
	side: "BUY",
	symbol: "BTC_USD",
	price: 6_500_000n, // 65000.00
	qty: 10_000n, // 1.0000 BTC
});

engine.book.getDepth("BTC_USD");
engine.trade.list("BTC_USD");
engine.event.on("fill.created", (event) => console.log(event));
```

See the [engine docs](docs/engine.mdx) for the module layout and event types.

## Development

| Command                         | Description                                                          |
| ------------------------------- | -------------------------------------------------------------------- |
| `bun install`                   | Install all workspace dependencies                                   |
| `bun run dev`                   | Run API and web dev servers together                                 |
| `bun run test`                  | Run engine and API unit tests                                         |
| `bun run test:integration`      | Run cross-service API + Postgres integration tests                    |
| `bun run build`                 | Build API and web packages                                           |
| `bun run bench`                 | Run benchmarks against a seeded Postgres database                    |
| `make setup`                    | Install, start Postgres, generate/migrate/seed, and start dev servers |
| `make test`                     | Run unit and integration tests                                       |
| `docker compose up -d` / `down` | Start / stop the Postgres container                                  |

Integration tests and benchmarks use `.env.test` with the isolated test Postgres (`bun run test:env`, port 5433; `make test` starts it automatically). Benchmarks recreate the test database on each run, so development data is untouched.
