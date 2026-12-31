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

test("modules share state through the engine", () => {
	const engine = createEngine({ markets: [MARKET] });
	engine.balance.deposit("buyer", "USD", 1_000_000n);
	engine.balance.deposit("seller", "BTC", 100_000n);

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
	const unsubscribe = engine.event.onAny((event) => {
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

	expect(buy.status).toBe("FILLED");
	expect(events).toContain("fill.created");
	expect(engine.trade.list("BTC_USD")).toHaveLength(1);
	expect(engine.balance.get("buyer", "BTC")).toEqual({ available: 50_000n, locked: 0n });
	expect(engine.book.getDepth("BTC_USD")).toMatchObject({ asks: [] });
	expect(engine.order.listOpen("buyer")).toEqual([]);
});

test("engine instances do not share state", () => {
	const first = createEngine({ markets: [MARKET] });
	const second = createEngine({ markets: [MARKET] });

	first.balance.deposit("trader", "USD", 100_000n);
	placeOrder(first, {
		id: "order-1",
		userId: "trader",
		side: "BUY",
		type: "LIMIT",
		symbol: "BTC_USD",
		price: 10_000n,
		qty: 10_000n,
	});

	expect(first.order.listOpen("trader")).toHaveLength(1);
	expect(second.order.listOpen("trader")).toEqual([]);
	expect(second.balance.get("trader")).toEqual({});
});

test("reset clears runtime state but keeps markets configured", () => {
	const engine = createEngine({ markets: [MARKET] });
	engine.balance.deposit("trader", "USD", 1_000n);

	engine.reset();

	expect(engine.market.get("BTC_USD").symbol).toBe("BTC_USD");
	expect(engine.balance.get("trader")).toEqual({});
	expect(engine.order.listOpen("trader")).toEqual([]);
});
