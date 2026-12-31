# PaperDrill v1 (legacy)

This directory is the **archived v1 PaperDrill exchange**. As of 2026-12-31 it is frozen and no longer maintained, hosted, or developed.

## What is here

The original multi-service architecture: `backend`, `engine`, `worker`, `market-maker`, `frontend`, `docs`, `benchmarks`, and `tests`, coordinated through Redis and PostgreSQL. The final release is [`v1.4.1`](https://github.com/hars-21/paperdrill/releases/tag/v1.4.1) (`0a24b56d`).

The code point is preserved as:

- Tag: `legacy/v1` — annotated tag on the final v1 code commit.
- Branch: `archive/v1` — points at the same commit.

No new features, dependency updates, or security fixes will land on this tree. Existing tags `v0.1.0-beta` through `v1.4.1` remain available for historical reference.

## Why it was archived

Running four services plus Redis, PostgreSQL, snapshots, and a market-maker was too complex to maintain and too expensive to keep hosted. It has been replaced by a single-process exchange that can run within free-tier limits.

## Where development continues

The simplified v2 exchange (in-process engine, one API process, PostgreSQL, guest trading, self-hostable demo) is being prepared on the `refactor/simulator` branch and will replace `main` in the next PR. Once that merge happens, `main` will track v2 and this legacy tree remains reachable through `legacy/v1` and `archive/v1`.

`README.md` and `AGENTS.md` in this tree describe v1 only.
