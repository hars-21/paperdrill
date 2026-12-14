import { beforeEach, expect, test } from "bun:test";
import { cancelOrder, createTestEngine, placeOrder } from "./utils";
import type { Engine } from "../src";

let engine: Engine;

beforeEach(() => {
	engine = createTestEngine();
});

test("a user sees only their own active orders", async () => {
	const ownOrder = placeOrder(engine, {
		id: crypto.randomUUID(),
		userId: "1",
		side: "BUY",
		type: "LIMIT",
		symbol: "BTC_USD",
		price: 10000n,
		qty: 50000n,
	});

	placeOrder(engine, {
		id: crypto.randomUUID(),
		userId: "2",
		side: "SELL",
		type: "LIMIT",
		symbol: "BTC_USD",
		price: 20000n,
		qty: 50000n,
	});

	const result = engine.orders.listOpen("1");

	expect(result).toHaveLength(1);
	expect(result[0]).toMatchObject({ id: ownOrder.id, userId: "1", status: "OPEN" });
});

test("a partially filled limit order remains open with its filled quantity", async () => {
	const order = placeOrder(engine, {
		id: crypto.randomUUID(),
		userId: "1",
		side: "BUY",
		type: "LIMIT",
		symbol: "BTC_USD",
		price: 10000n,
		qty: 100000n,
	});

	placeOrder(engine, {
		id: crypto.randomUUID(),
		userId: "2",
		side: "SELL",
		type: "LIMIT",
		symbol: "BTC_USD",
		price: 10000n,
		qty: 40000n,
	});

	const result = engine.orders.listOpen("1");

	expect(result).toHaveLength(1);
	expect(result[0]).toMatchObject({
		id: order.id,
		status: "PARTIALLY_FILLED",
		qty: 100000n,
		filledQty: 40000n,
	});
});

test("cancelled orders are removed from the active order list", async () => {
	const order = placeOrder(engine, {
		id: crypto.randomUUID(),
		userId: "1",
		side: "BUY",
		type: "LIMIT",
		symbol: "BTC_USD",
		price: 10000n,
		qty: 50000n,
	});

	cancelOrder(engine, "1", order.id);

	expect(engine.orders.listOpen("1")).toEqual([]);
});

test("filled orders are removed from the active order list", async () => {
	placeOrder(engine, {
		id: crypto.randomUUID(),
		userId: "1",
		side: "BUY",
		type: "LIMIT",
		symbol: "BTC_USD",
		price: 10000n,
		qty: 50000n,
	});

	placeOrder(engine, {
		id: crypto.randomUUID(),
		userId: "2",
		side: "SELL",
		type: "LIMIT",
		symbol: "BTC_USD",
		price: 10000n,
		qty: 50000n,
	});

	expect(engine.orders.listOpen("1")).toEqual([]);
});
