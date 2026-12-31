> [!IMPORTANT]
> **PaperDrill v1 is legacy and archived.** This tree is the original multi-service exchange, frozen at `v1.4.1` (`legacy/v1` tag, `archive/v1` branch). It is no longer maintained or deployed. Development has moved to the simplified single-process v2 exchange, which will replace `main`; until then the v2 code lives on the `refactor/simulator` branch. See [LEGACY.md](LEGACY.md) for details.

<div align="center">
  <h1>PaperDrill <sub>v1 (legacy)</sub></h1>
  <p><strong>Competitive trading, powered by a real matching engine.</strong></p>

  <p>
    <a href="https://github.com/hars-21/paperdrill/releases/tag/v1.4.1"><img alt="Legacy release v1.4.1" src="https://img.shields.io/badge/legacy-v1.4.1-6d5dfc"></a>
    <a href="https://github.com/hars-21/paperdrill/actions/workflows/test.yml"><img alt="Legacy CI" src="https://github.com/hars-21/paperdrill/actions/workflows/test.yml/badge.svg?branch=main&event=push"></a>
    <img alt="Bun" src="https://img.shields.io/badge/runtime-Bun-000000?logo=bun&logoColor=white">
    <img alt="Docker" src="https://img.shields.io/badge/deployment-Docker-2496ed?logo=docker&logoColor=white">
    <a href="https://docs.paperdrill.dev"><img alt="Documentation" src="https://img.shields.io/badge/docs-paperdrill.dev-E11D48?logo=mintlify&logoColor=white"></a>
  </p>

  <p>
    <a href="https://paperdrill.dev">Platform</a> ·
    <a href="https://docs.paperdrill.dev">API documentation</a> ·
    <a href="https://api.paperdrill.dev">API</a>
  </p>
</div>

PaperDrill is a competitive trading platform built around credit markets, a real matching engine, and a public leaderboard. Trade through the web interface or connect a bot through the API, build a measurable record, and compete without risking capital.

Everything below documents the archived v1 platform. For the current single-process exchange, see [LEGACY.md](LEGACY.md) for the transition notes and the `refactor/simulator` branch for v2.

## Features

- **Live matching engine** — price-time priority matching rather than mocked fills.
- **Real-time market data** — order book, trades, tickers, and updating candles over WebSocket.
- **Persistent accounts** — credit balances, open orders, order history, and trade history.
- **Public leaderboard** — compare portfolio performance with other traders.
- **Scoped API keys** — programmable account access and order management.
- **Bot-friendly API** — REST trading endpoints and public WebSocket feeds.
- **Daily credit** — idempotent recurring credit with an adjustable PnL baseline.

## Architecture

![PaperDrill architecture](/assets/architecture.png)

| Service        | Responsibility                                                              |
| -------------- | --------------------------------------------------------------------------- |
| `frontend`     | React SPA for markets, trading, account management, and leaderboard         |
| `docs`         | Mintlify site for product guides and API documentation                      |
| `backend`      | Express REST/WebSocket API, authentication, validation, and market metadata |
| `engine`       | In-memory balances, order books, matching, and periodic snapshots           |
| `worker`       | Persists orders/fills/balances and derives candles and tickers              |
| `market-maker` | Single internal liquidity service that keeps every book live and active     |
| PostgreSQL     | Accounts, markets, orders, fills, candles, credits, and leaderboard data    |
| Redis          | Commands, responses, event streams, pub/sub, and runtime checkpoints        |

Backend, engine, worker, and market-maker communicate through Redis; the market-maker also restores its state from PostgreSQL. Production uses an external PostgreSQL provider; Redis and engine snapshots use persistent Docker volumes, with nginx running on the application host.

## Tech Stack

| Layer          | Technology                                |
| -------------- | ----------------------------------------- |
| Runtime        | Bun + TypeScript                          |
| Frontend       | React 19, Tailwind CSS 4, TanStack Query  |
| API            | Express 5, WebSocket (`ws`), Zod          |
| Data           | PostgreSQL/TimescaleDB, Prisma 7, Redis 7 |
| Observability  | Structured service logs, Sentry, PostHog  |
| Infrastructure | Docker Compose, nginx, GHCR, Cloudflare   |
