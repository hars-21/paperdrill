import { beforeEach, expect, test } from "bun:test";
import { createTestEngine } from "./utils";
import type { Engine } from "../src";

let engine: Engine;

beforeEach(() => {
	engine = createTestEngine();
});

test("a daily credit is applied only once for the same credit id", async () => {
	const payload = { creditId: "daily-credit-1", userId: "3", asset: "USD", amount: "10000" };

	const first = engine.balances.credit(payload.creditId, payload.userId, payload.asset, BigInt(payload.amount));
	const duplicate = engine.balances.credit(payload.creditId, payload.userId, payload.asset, BigInt(payload.amount));

	expect(first.applied).toBe(true);
	expect(duplicate.applied).toBe(false);
	expect(engine.balances.get("3", "USD")).toEqual({ USD: { available: 10000n, locked: 0n } });
	expect(engine.balances.hasAppliedCredit("daily-credit-1")).toBe(true);
});

test("a rejected credit id remains retryable", async () => {
	const payload = { creditId: "daily-credit-2", userId: "3", asset: "UNKNOWN", amount: "10000" };

	expect(() =>
		engine.balances.credit(payload.creditId, payload.userId, payload.asset, BigInt(payload.amount)),
	).toThrow("Unknown asset: UNKNOWN");
	expect(engine.balances.hasAppliedCredit("daily-credit-2")).toBe(false);
});
