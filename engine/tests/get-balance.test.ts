import { beforeEach, expect, test } from "bun:test";
import { cancelOrder, createTestEngine, placeOrder } from "./utils";
import type { Engine } from "../src";

let engine: Engine;

beforeEach(() => {
	engine = createTestEngine();
});

test("reading a new user balance does not initialize funds", () => {
	const balance = engine.balances.get("3");

	expect(balance).toEqual({});
	expect(engine.balances.get("3")).toEqual({});
});

test("all-balances snapshot is isolated from later balance changes", async () => {
	const snapshot = engine.balances.list();
	engine.balances.setBalance("1", "USD", { available: 0n, locked: 0n });

	expect(snapshot["1"]?.USD?.available).toBe(1000000n);
});

test("initializes a new user with only the starting asset", () => {
	const balance = engine.balances.initialize("3", "USD", 100000n);

	expect(balance).toEqual({
		USD: {
			available: 100000n,
			locked: 0n,
		},
	});
});

test("does not grant the starting balance twice", () => {
	engine.balances.initialize("3", "USD", 100000n);
	engine.balances.initialize("3", "USD", 100000n);

	expect(engine.balances.get("3").USD?.available).toBe(100000n);
});

test("a fill adds acquired assets to sparse balances", async () => {
	engine.balances.setBalance("1", "USD", null);
	engine.balances.setBalance("2", "BTC", null);

	placeOrder(engine, {
		id: crypto.randomUUID(),
		userId: "1",
		side: "SELL",
		type: "LIMIT",
		symbol: "BTC_USD",
		price: 10000n,
		qty: 50000n,
	});
	placeOrder(engine, {
		id: crypto.randomUUID(),
		userId: "2",
		side: "BUY",
		type: "LIMIT",
		symbol: "BTC_USD",
		price: 10000n,
		qty: 50000n,
	});

	expect(engine.balances.get("1").USD).toEqual({ available: 50000n, locked: 0n });
	expect(engine.balances.get("2").BTC).toEqual({ available: 50000n, locked: 0n });
});

test("buyer balance after fill", async () => {
	placeOrder(engine, {
		id: crypto.randomUUID(),
		userId: "1",
		side: "SELL",
		type: "LIMIT",
		symbol: "BTC_USD",
		price: 10000n,
		qty: 50000n,
	});
	placeOrder(engine, {
		id: crypto.randomUUID(),
		userId: "2",
		side: "BUY",
		type: "LIMIT",
		symbol: "BTC_USD",
		price: 10000n,
		qty: 50000n,
	});

	const balance = engine.balances.get("2");

	expect(balance).toMatchObject({
		USD: {
			available: 950000n,
			locked: 0n,
		},
		BTC: {
			available: 1050000n,
			locked: 0n,
		},
	});
});

test("seller balance after fill", async () => {
	placeOrder(engine, {
		id: crypto.randomUUID(),
		userId: "1",
		side: "SELL",
		type: "LIMIT",
		symbol: "BTC_USD",
		price: 10000n,
		qty: 50000n,
	});
	placeOrder(engine, {
		id: crypto.randomUUID(),
		userId: "2",
		side: "BUY",
		type: "LIMIT",
		symbol: "BTC_USD",
		price: 10000n,
		qty: 50000n,
	});

	const balance = engine.balances.get("1");

	expect(balance).toMatchObject({
		USD: {
			available: 1050000n,
			locked: 0n,
		},
		BTC: {
			available: 950000n,
			locked: 0n,
		},
	});
});

test("open order should lock balance", async () => {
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
		price: 20000n,
		qty: 50000n,
	});

	const buyerBalance = engine.balances.get("1");
	const sellerBalance = engine.balances.get("2");

	expect(buyerBalance).toMatchObject({
		USD: {
			available: 950000n,
			locked: 50000n,
		},
	});

	expect(sellerBalance).toMatchObject({
		BTC: {
			available: 950000n,
			locked: 50000n,
		},
	});
});

test("cancelled order should unlock balance", async () => {
	const order = placeOrder(engine, {
		id: crypto.randomUUID(),
		userId: "1",
		side: "BUY",
		type: "LIMIT",
		symbol: "BTC_USD",
		price: 10000n,
		qty: 50000n,
	});

	expect(engine.balances.get("1")).toMatchObject({
		USD: {
			available: 950000n,
			locked: 50000n,
		},
	});

	cancelOrder(engine, "1", order.id);

	expect(engine.balances.get("1")).toMatchObject({
		USD: {
			available: 1000000n,
			locked: 0n,
		},
	});
});

test("cancel after a partial fill keeps the purchase and refunds only the remainder", async () => {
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

	cancelOrder(engine, "1", order.id);

	expect(engine.balances.get("1")).toMatchObject({
		USD: { available: 960000n, locked: 0n },
		BTC: { available: 1040000n, locked: 0n },
	});
});

test("a filled limit buy refunds price improvement", async () => {
	placeOrder(engine, {
		id: crypto.randomUUID(),
		userId: "1",
		side: "SELL",
		type: "LIMIT",
		symbol: "BTC_USD",
		price: 10000n,
		qty: 50000n,
	});

	placeOrder(engine, {
		id: crypto.randomUUID(),
		userId: "2",
		side: "BUY",
		type: "LIMIT",
		symbol: "BTC_USD",
		price: 20000n,
		qty: 50000n,
	});

	expect(engine.balances.get("2")).toMatchObject({
		USD: { available: 950000n, locked: 0n },
		BTC: { available: 1050000n, locked: 0n },
	});
});

test("a partially filled market sell unlocks the unfilled quantity", async () => {
	placeOrder(engine, {
		id: crypto.randomUUID(),
		userId: "1",
		side: "BUY",
		type: "LIMIT",
		symbol: "BTC_USD",
		price: 10000n,
		qty: 20000n,
	});

	const order = placeOrder(engine, {
		id: crypto.randomUUID(),
		userId: "2",
		side: "SELL",
		type: "MARKET",
		symbol: "BTC_USD",
		price: null,
		qty: 50000n,
	});

	expect(order).toMatchObject({ status: "CANCELLED", filledQty: 20000n });
	expect(engine.balances.get("2")).toMatchObject({
		USD: { available: 1020000n, locked: 0n },
		BTC: { available: 980000n, locked: 0n },
	});
});

test("an affordable market buy can fill across multiple price levels", async () => {
	placeOrder(engine, {
		id: crypto.randomUUID(),
		userId: "1",
		side: "SELL",
		type: "LIMIT",
		symbol: "BTC_USD",
		price: 10000n,
		qty: 10000n,
	});

	placeOrder(engine, {
		id: crypto.randomUUID(),
		userId: "1",
		side: "SELL",
		type: "LIMIT",
		symbol: "BTC_USD",
		price: 20000n,
		qty: 40000n,
	});

	const order = placeOrder(engine, {
		id: crypto.randomUUID(),
		userId: "2",
		side: "BUY",
		type: "MARKET",
		symbol: "BTC_USD",
		price: null,
		qty: 50000n,
	});

	expect(order).toMatchObject({
		status: "FILLED",
		filledQty: 50000n,
		averagePrice: 18000n,
	});
	expect(engine.balances.get("2")).toMatchObject({
		USD: { available: 910000n, locked: 0n },
		BTC: { available: 1050000n, locked: 0n },
	});
});
