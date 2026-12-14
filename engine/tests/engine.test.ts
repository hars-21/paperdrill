import { expect, test } from "bun:test";
import { createEngine } from "../src";
import { placeOrder } from "./utils";

const MARKET = {
	symbol: "BTC_USD",
	baseAsset: "BTC",
	quoteAsset: "USD",
	pricePrecision: 2,
	qtyPrecision: 4,
};

test("modules are reachable from the central engine and share its state", () => {
	const engine = createEngine({ markets: [MARKET] });
	engine.balances.setBalance("buyer", "USD", { available: 1_000_000n, locked: 0n });
	engine.balances.setBalance("seller", "BTC", { available: 100_000n, locked: 0n });

	placeOrder(engine, {
		id: "sell-1",
		userId: "seller",
		side: "SELL",
		type: "LIMIT",
		symbol: "BTC_USD",
		price: 10_000n,
		qty: 50_000n,
	});

	const events: string[] = [];
	const unsubscribe = engine.events.onAny((event) => {
		events.push(event.type);
	});
	const buy = placeOrder(engine, {
		id: "buy-1",
		userId: "buyer",
		side: "BUY",
		type: "LIMIT",
		symbol: "BTC_USD",
		price: 10_000n,
		qty: 50_000n,
	});
	unsubscribe();

	expect(buy).toMatchObject({ status: "FILLED", filledQty: 50_000n });
	expect(events).toContain("fill.created");
	expect(engine.trades.list("BTC_USD")).toHaveLength(1);
	expect(engine.balances.get("buyer", "BTC")).toEqual({ BTC: { available: 50_000n, locked: 0n } });
	expect(engine.orderbook.getDepth("BTC_USD")).toMatchObject({ lastUpdateId: 2, asks: [] });
	expect(engine.orders.listOpen("buyer")).toEqual([]);
});

test("engine instances do not share state", () => {
	const first = createEngine({ markets: [MARKET] });
	const second = createEngine({ markets: [MARKET] });

	first.balances.setBalance("trader", "USD", { available: 100_000n, locked: 0n });
	placeOrder(first, {
		id: "order-1",
		userId: "trader",
		side: "BUY",
		type: "LIMIT",
		symbol: "BTC_USD",
		price: 10_000n,
		qty: 10_000n,
	});

	expect(first.orders.listOpen("trader")).toHaveLength(1);
	expect(second.orders.listOpen("trader")).toEqual([]);
	expect(second.balances.get("trader")).toEqual({});
});

test("event buffer is drained after reading", () => {
	const engine = createEngine({ markets: [MARKET] });
	engine.balances.deposit("trader", "USD", 1_000n);

	expect(engine.events.list()).toHaveLength(1);
	expect(engine.events.drainEvents()).toHaveLength(1);
	expect(engine.events.list()).toHaveLength(0);
});
