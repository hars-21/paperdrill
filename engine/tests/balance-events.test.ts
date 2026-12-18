import { beforeEach, expect, test } from "bun:test";
import type { BalanceChangedEvent } from "../src/types/event";
import { cancelOrder, createTestEngine, placeOrder } from "./utils";
import type { Engine } from "../src";

let engine: Engine;
const events: BalanceChangedEvent[] = [];
let unsubscribe: () => void;

beforeEach(() => {
	engine = createTestEngine();
	events.length = 0;
	unsubscribe?.();
	unsubscribe = engine.event.on("balance.changed", (event) => {
		if (event.type === "balance.changed") events.push(event);
	});
});

function balanceEvents(reason: BalanceChangedEvent["reason"]) {
	return events.filter((event) => event.reason === reason);
}

test("a deposit emits a balance.changed event", () => {
	engine.balance.deposit("1", "USD", 500n);

	expect(balanceEvents("deposited")).toEqual([
		expect.objectContaining({
			userId: "1",
			asset: "USD",
			available: 1000500n,
			locked: 0n,
			deltaAvailable: 500n,
			deltaLocked: 0n,
			referenceId: null,
		}),
	]);
});

test("an initialize event is emitted for a new starter balance", () => {
	engine.balance.initialize("3", "USD", 10_000n);

	expect(balanceEvents("initialized")).toEqual([
		expect.objectContaining({
			userId: "3",
			asset: "USD",
			available: 10_000n,
			locked: 0n,
			deltaAvailable: 10_000n,
			deltaLocked: 0n,
		}),
	]);
});

test("locking an order references the order", () => {
	placeOrder(engine, {
		id: "order-1",
		userId: "1",
		side: "BUY",
		type: "LIMIT",
		symbol: "BTC_USD",
		price: 10000n,
		qty: 100n,
	});

	expect(balanceEvents("order.locked")).toEqual([
		expect.objectContaining({
			userId: "1",
			asset: "USD",
			deltaAvailable: -100n,
			deltaLocked: 100n,
			referenceId: "order-1",
			symbol: "BTC_USD",
		}),
	]);
});

test("cancelling an order emits the release event", () => {
	const order = placeOrder(engine, {
		id: "order-2",
		userId: "1",
		side: "BUY",
		type: "LIMIT",
		symbol: "BTC_USD",
		price: 10000n,
		qty: 100n,
	});

	events.length = 0;
	cancelOrder(engine, "1", order.id);

	expect(balanceEvents("order.released")).toEqual([
		expect.objectContaining({
			userId: "1",
			asset: "USD",
			deltaAvailable: 100n,
			deltaLocked: -100n,
			referenceId: "order-2",
		}),
	]);
});

test("a fill emits one balance event per side and asset", () => {
	placeOrder(engine, {
		id: "sell-order",
		userId: "1",
		side: "SELL",
		type: "LIMIT",
		symbol: "BTC_USD",
		price: 10000n,
		qty: 50n,
	});

	events.length = 0;

	const result = placeOrder(engine, {
		id: "buy-order",
		userId: "2",
		side: "BUY",
		type: "LIMIT",
		symbol: "BTC_USD",
		price: 10000n,
		qty: 50n,
	});

	const fill = result.fills[0]!;
	const settled = balanceEvents("fill.settled");

	expect(settled).toHaveLength(4);
	expect(settled).toEqual(
		expect.arrayContaining([
			expect.objectContaining({
				userId: "2",
				asset: "USD",
				deltaAvailable: 0n,
				deltaLocked: -50n,
				referenceId: fill.id,
				symbol: "BTC_USD",
			}),
			expect.objectContaining({
				userId: "2",
				asset: "BTC",
				deltaAvailable: 50n,
				deltaLocked: 0n,
				referenceId: fill.id,
				symbol: "BTC_USD",
			}),
			expect.objectContaining({
				userId: "1",
				asset: "USD",
				deltaAvailable: 50n,
				deltaLocked: 0n,
				referenceId: fill.id,
				symbol: "BTC_USD",
			}),
			expect.objectContaining({
				userId: "1",
				asset: "BTC",
				deltaAvailable: 0n,
				deltaLocked: -50n,
				referenceId: fill.id,
				symbol: "BTC_USD",
			}),
		]),
	);
});
