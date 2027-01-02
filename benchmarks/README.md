# PaperDrill Benchmarks

The suite starts the real API on the port from `.env.test` (8100 by default) and measures the main exchange paths. It uses the `paperdrill_test` database, which is dropped and recreated on every run. Development data is not touched.

## Run locally

With the test Postgres running (`bun run test:env` from the repo root):

```sh
bun run bench
```

## Benchmarks

| Benchmark              | Default workload               | What it measures                                                    |
| ---------------------- | ------------------------------ | ------------------------------------------------------------------- |
| Engine only            | 100,000 orders                 | Matching throughput without HTTP or Postgres                        |
| Unmatched limit orders | 10,000 orders                  | HTTP throughput and latency while orders stay open                  |
| Matched limit orders   | 5,000 orders                   | HTTP throughput and latency with one fill per order                 |
| Single-order sweep     | 1,000 resting orders           | Time for one order to fill 1,000 resting orders                     |
| WebSocket fan-out      | 500 connections and 20 updates | Connection time, and latency from placing an order to each delivery |

The API answers orders from memory and saves them to Postgres in the background. The order benchmarks also report how long Postgres needs to catch up after the last order.

Any rejected order, unexpected order status, or missing WebSocket update fails the run.

## Settings

Change the workload with environment variables:

| Variable           | Default | Maximum |
| ------------------ | ------: | ------: |
| `ENGINE_ORDERS`    | 100,000 |         |
| `HTTP_CONCURRENCY` |      50 |         |
| `UNMATCHED_ORDERS` |  10,000 |         |
| `MATCHED_ORDERS`   |   5,000 |  10,000 |
| `SWEEP_ORDERS`     |   1,000 |   1,000 |
| `WS_CONNECTIONS`   |     500 |         |
| `WS_UPDATES`       |      20 |         |

```sh
MATCHED_ORDERS=10000 bun run bench
```

The load generator, API, and Postgres share one machine, so only compare results from the same hardware.
