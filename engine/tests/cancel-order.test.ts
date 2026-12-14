import { beforeEach, expect, test } from "bun:test";
import { cancelOrder, createTestEngine, placeOrder } from "./utils";
import type { Engine } from "../src";

let engine: Engine;

beforeEach(() => {
	engine = createTestEngine();
});

test("cancel open limit order", async () => {
	const order = placeOrder(engine, {
		id: crypto.randomUUID(),
		userId: "1",
		side: "BUY",
		type: "LIMIT",
		symbol: "BTC_USD",
		price: 10000n,
		qty: 100000n,
	});

	expect(cancelOrder(engine, "1", order.id)).toMatchObject({
		id: order.id,
		qty: 100000n,
		filledQty: 0n,
		status: "CANCELLED",
	});

	expect(engine.orderbook.getDepth("BTC_USD")).toMatchObject({
		symbol: "BTC_USD",
		bids: [],
		asks: [],
	});
});

test("cancel partially filled order", async () => {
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

	expect(cancelOrder(engine, "1", order.id)).toMatchObject({
		id: order.id,
		qty: 100000n,
		filledQty: 40000n,
		status: "CANCELLED",
	});

	expect(engine.orderbook.getDepth("BTC_USD")).toMatchObject({
		symbol: "BTC_USD",
		bids: [],
		asks: [],
	});
});

test("cancel filled order", async () => {
	const order = placeOrder(engine, {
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

	expect(() => cancelOrder(engine, "1", order.id)).toThrow(
		"Filled orders cannot be cancelled",
	);
});

test("cancel already cancelled order", async () => {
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

	const result = cancelOrder(engine, "1", order.id);
	expect(result).toMatchObject({ message: "Order already cancelled" });
});

test("cancel unknown order", async () => {
	expect(() => cancelOrder(engine, "1", "invalid-order-id")).toThrow("Order not found");
});

test("user tries to cancel another user's order", async () => {
	const order = placeOrder(engine, {
		id: crypto.randomUUID(),
		userId: "1",
		side: "BUY",
		type: "LIMIT",
		symbol: "BTC_USD",
		price: 10000n,
		qty: 50000n,
	});

	expect(() => cancelOrder(engine, "2", order.id)).toThrow("Order not found");
});
