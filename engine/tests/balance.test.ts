import { beforeEach, expect, test } from "bun:test";
import { createTestEngine } from "./utils";
import type { Engine } from "../src";

let engine: Engine;

beforeEach(() => {
	engine = createTestEngine();
});

test("deposit creates a balance for a known asset", () => {
	const balance = engine.balance.deposit("3", "USD", 10_000n);

	expect(balance).toEqual({ available: 10_000n, locked: 0n });
	expect(engine.balance.get("3", "USD")).toEqual({ available: 10_000n, locked: 0n });
});

test("initialize is idempotent for the starter balance", () => {
	const first = engine.balance.initialize("3", "USD", 10_000n);
	const second = engine.balance.initialize("3", "USD", 99_999n);

	expect(first).toEqual({ available: 10_000n, locked: 0n });
	expect(second).toEqual({ available: 10_000n, locked: 0n });
});

test("unknown asset is rejected", () => {
	expect(() => engine.balance.deposit("3", "UNKNOWN", 1n)).toThrow("Unknown asset: UNKNOWN");
});
