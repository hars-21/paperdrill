import { beforeEach, expect, test } from "bun:test";
import { createTestEngine } from "./utils";
import type { Engine } from "../src";

let engine: Engine;

beforeEach(() => {
	engine = createTestEngine();
});

test("returns balance for a valid user", () => {
	expect(engine.balance.get("1", "USD")).toEqual({ available: 1_000_000n, locked: 0n });
	expect(engine.balance.get("1", "BTC")).toEqual({ available: 1_000_000n, locked: 0n });
});

test("returns null for a missing asset and empty object for a missing user", () => {
	expect(engine.balance.get("1", "ETH")).toBeNull();
	expect(engine.balance.get("3")).toEqual({});
});

test("balance snapshots are isolated from later mutations", () => {
	const snapshot = engine.balance.get("1");
	engine.balance.deposit("1", "USD", 500n);

	expect(snapshot.USD).toEqual({ available: 1_000_000n, locked: 0n });
	expect(engine.balance.get("1", "USD")).toEqual({ available: 1_000_500n, locked: 0n });
});
