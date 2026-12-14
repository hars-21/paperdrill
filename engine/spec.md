# Engine Specification

`@paperdrill/engine` is a pure, synchronous, in-process order matching package. It has no Redis, database, network, environment configuration, or background workers.

Each `createEngine()` call creates one isolated engine instance with independent state.

```ts
import { createEngine } from "@paperdrill/engine";

const engine = createEngine({ markets: [BTC_USD] });

engine.balance.deposit("alice", "USD", 1_000_000n);

engine.order.submit({
	id: "1",
	userId: "alice",
	type: "LIMIT",
	side: "BUY",
	// ...
});

engine.trade.list("BTC_USD", { limit: 10 });
```

## Architecture

```text
createEngine(options)
 ├── event       (pub/sub + event buffer)
 ├── market      (market & asset metadata)
 ├── orderbook   (resting orders, price levels, depth) ──▶ event
 ├── balance     (available/locked funds) ──────────────▶ market, orderbook, event
 ├── trade       (trade/fill history) ──────────────────▶ market
 ├── match()     ← central private matching logic
 └── order       (order lifecycle) ─────────────────────▶ all modules + match()
```

- Each module is a `create*` factory (`src/modules/*.ts`) with closure-private state and a narrow returned API. Nothing outside the factory can directly read or mutate its state.
- Matching is central, owned by `src/engine.ts`, not by any module. `match(order)` walks the book, produces fills, and delegates state updates to modules.
- `order` receives `match` as a dependency and coordinates validation, locking, matching, settlement, release, and events during `submit()`.
- All money and quantity values are `bigint`.
- Events are emitted in-process. `depth.changed` increments `orderbook`'s depth revision but is not added to the event buffer.

## Central Engine (`src/engine.ts`)

| Name                         | Kind    | Description                                                                                                                                                       |
| ---------------------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `createEngine(options?)`     | Public  | Creates and wires the six modules. Options: `{ markets?, tradeHistoryLimit? }`.                                                                                   |
| `engine.configure(metadata)` | Public  | Replaces market metadata and resets all module state.                                                                                                             |
| `engine.reset()`             | Public  | Clears all module state.                                                                                                                                          |
| `match(order)`               | Private | Price-time matching loop: checks price limits, consumes resting orders, creates `Fill` records, records trades, settles levels, and rests the unfilled remainder. |

### Module naming convention

All domain modules use singular names:

- `market`
- `event`
- `orderbook`
- `balance`
- `trade`
- `order`

The public API follows:

```ts
engine.<module>.<action>()
```

Use:

- `create()` for creation.
- `submit()` for order submission.
- `get()` for retrieving one resource.
- `list()` for retrieving collections.
- `update()` for updates.
- `delete()` for deletion.
- Domain-specific verbs such as `deposit()`, `cancel()`, `lock()`, and `execute()` where appropriate.

Do not mix singular and plural module namespaces.

## Module Reference

### `market` (`src/modules/market.ts`)

**State:**

- `markets: Map<symbol, MarketMetadata>`
- `assets: Set<asset>`

**Private:**

- None.

**Public:**

- `configure()`
- `get(symbol)` — retrieves one market.
- `requireAsset(asset)` — validates and requires an asset.
- `hasAsset(asset)` — checks whether an asset exists.
- `list()` — returns all configured markets.
- `reset()`

### `event` (`src/modules/event.ts`)

**State:**

- `listeners: Map<type, Handler[]>`
- `anyListeners: Handler[]`
- `recorded: EngineEvent[]`

**Private:**

- `runHandlers()` — isolates and logs synchronous/asynchronous handler errors.

**Public:**

- `on()` — subscribes to a specific event type; returns an unsubscribe function.
- `onAny()` — subscribes to all events; returns an unsubscribe function.
- `emit()` — emits an event.
- `list()` — returns recorded events.
- `drainEvents()` — returns and clears recorded events.
- `clearEvents()`
- `reset()`

### `orderbook` (`src/modules/orderbook.ts`)

**State:**

- `books: Map<symbol, Book>` containing:
  - `bids` and `asks` price-to-`PriceLevel` maps.
  - Cached `bestBid` and `bestAsk`.
- `depthRevision: number`

**Private:**

- `getBook()` — validates symbol and lazily creates a book.
- `recomputeBestPrice()`
- `emitDepthChange()`

**Public:**

- `add()`
- `remove()`
- `getBestPrice()`
- `getLevel()`
- `listPrices()`
- `settleLevel()`
- `getDepth()`
- `reset()`

`getDepth()` returns stringified bid/ask levels and `lastUpdateId: depthRevision`.

### `balance` (`src/modules/balance.ts`)

**State:**

- `balances: Map<userId, Record<asset, Balance>>`, where `Balance` contains `{ available, locked }`.
- `appliedCredits: Set<creditId>`

**Private:**

- `qtyScale`
- `copyBalance`
- `copyUserBalance`
- `getUserBalance`
- `getAssetBalance`
- `ensureAssetBalance`
- `emitBalanceChanged`

**Public:**

- `deposit()`
- `initialize()`
- `credit()`
- `lock()`
- `settleFills()`
- `release()`
- `get(userId, asset)` — retrieves one user's balance for one asset.
- `list(userId)` — retrieves all asset balances for a user.
- `setBalance()`
- `hasAppliedCredit()`
- `reset()`

Behavior:

- `lock()` prices MARKET buys from current asks.
- `release()` refunds `lockedAmount - spentAmount` for buys or `qty - filledQty` for sells.

### `trade` (`src/modules/trade.ts`)

**Purpose:** Maintains recent trade/fill history independently of the order lifecycle.

**State:**

- `trades: Map<symbol, Fill[]>` — capped history per symbol.
- `historyLimit: number` — maximum number of retained fills per symbol. Defaults to `50`.

**Private:**

- None.

**Public:**

- `record(fill)` — records a new fill.
- `list(symbol, options?)` — retrieves recent fills for a market.
- `getHistoryLimit()` — returns the configured history limit.
- `setHistoryLimit(limit)` — updates the history limit.
- `reset()`

List signature:

```ts
trade.list(symbol, {
  limit?: number
});
```

Behavior:

- Results are scoped to the requested market.
- Results are returned newest first.
- `limit` controls the number of results returned, without changing the configured retention limit.
- If `limit` is omitted, the configured history limit applies.
- History is capped independently per market.
- Updating the history limit trims existing history when necessary.

**Configuration:**

```ts
const engine = createEngine({
	markets: [BTC_USD],
	tradeHistoryLimit: 100,
});
```

`tradeHistoryLimit` replaces the previous `recentTradesLimit` and internal `maxTrades` naming.

### `order` (`src/modules/order.ts`)

**Purpose:** Manages order submission, lifecycle, cancellation, and retrieval.

**State:**

- `orders: Map<id, InternalOrder>` — active and partially filled orders.
- `archived: Map<id, OrderStatus>` — final statuses retained for cancellation checks.

**Private:**

- `computeAveragePrice()`
- `toWireOrder()`
- `finalize()` — moves an order from `orders` to `archived`.

**Public:**

- `submit(payload)` — validates and submits an order.
- `cancel(userId, id)` — cancels an active order.
- `listOpen(userId)` — lists a user's active and partially filled orders.
- `get(id)` — retrieves one order.
- `finalize()`
- `reset()`

Behavior:

`submit()`:

1. Validates the payload using Zod (`src/schema`).
2. Locks the required funds.
3. Calls the central `match()` function.
4. Emits order and fill events.
5. Settles executed fills.
6. Releases unused locked funds.
7. Updates the order lifecycle and final status.

## Event Types (`src/types/event.ts`)

The engine emits the following event types:

- `order.created`
- `order.partially_filled`
- `order.filled`
- `order.cancelled`
- `fill.created`
- `depth.changed`
- `balance.changed`

## Naming and API Consistency

The following conventions apply across the entire package:

| Context                   | Convention        | Example                        |
| ------------------------- | ----------------- | ------------------------------ |
| Module names              | Singular          | `order`, `trade`               |
| Module directories        | Singular          | `src/modules/order/`           |
| Single resource retrieval | `get()`           | `order.get(id)`                |
| Collection retrieval      | `list()`          | `trade.list(symbol)`           |
| Creation                  | `create()`        | `market.create()` if supported |
| Submission                | `submit()`        | `order.submit()`               |
| Cancellation              | `cancel()`        | `order.cancel()`               |
| Configuration             | Descriptive names | `tradeHistoryLimit`            |
| Internal state            | Descriptive names | `historyLimit`                 |

### Important distinctions

- `get()` and `list()` are not interchangeable. Use `get()` for one resource and `list()` for collections.
- `trade.list()` returns fills/trades, not orders.
- `order.listOpen()` returns active and partially filled orders.
- `tradeHistoryLimit` controls retained history, whereas `trade.list({ limit })` controls the number of records returned by a particular query.
- Internal implementation details must remain private unless explicitly exposed through the module API.

## Design Principles

1. **Isolation:** Every engine instance owns independent state.
2. **Encapsulation:** Module state is closure-private.
3. **Single responsibility:** Each module owns one domain.
4. **Centralized matching:** Matching logic lives exclusively in `src/engine.ts`.
5. **Explicit dependencies:** Modules receive only the dependencies they require.
6. **Determinism:** Matching and settlement execute synchronously and deterministically.
7. **Consistency:** Public module names are singular, and collection retrieval consistently uses `list()`.
8. **No infrastructure dependencies:** The package remains independent of databases, Redis, networking, and background workers.
