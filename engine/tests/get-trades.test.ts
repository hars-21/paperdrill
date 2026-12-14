import { beforeEach, expect, test } from "bun:test";
import { createTestEngine, placeOrder } from "./utils";
import type { Engine } from "../src";

let engine: Engine;

beforeEach(() => {
	engine = createTestEngine();
});

test("no trades initially", async () => {
	const result = engine.trades.list("BTC_USD");

	expect(result).toHaveLength(0);
});

test("trades returned newest first", async () => {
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
		type: "MARKET",
		symbol: "BTC_USD",
		price: null,
		qty: 20000n,
	});

	placeOrder(engine, {
		id: crypto.randomUUID(),
		userId: "2",
		side: "BUY",
		type: "MARKET",
		symbol: "BTC_USD",
		price: null,
		qty: 30000n,
	});

	const result = engine.trades.list("BTC_USD");

	expect(result).toHaveLength(2);
	expect(result[0]).toMatchObject({ price: 10000n, qty: 30000n });
	expect(result[1]).toMatchObject({ price: 10000n, qty: 20000n });
});

test("repeated reads return trades in the same order", async () => {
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
		type: "MARKET",
		symbol: "BTC_USD",
		price: null,
		qty: 20000n,
	});

	placeOrder(engine, {
		id: crypto.randomUUID(),
		userId: "2",
		side: "BUY",
		type: "MARKET",
		symbol: "BTC_USD",
		price: null,
		qty: 30000n,
	});

	const firstRead = engine.trades.list("BTC_USD");
	const secondRead = engine.trades.list("BTC_USD");

	expect(firstRead.map((trade) => trade.id)).toEqual(secondRead.map((trade) => trade.id));
	expect(secondRead.map((trade) => trade.qty)).toEqual([30000n, 20000n]);
});

test("limit returns most recent trades", async () => {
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
		type: "MARKET",
		symbol: "BTC_USD",
		price: null,
		qty: 10000n,
	});

	placeOrder(engine, {
		id: crypto.randomUUID(),
		userId: "2",
		side: "BUY",
		type: "MARKET",
		symbol: "BTC_USD",
		price: null,
		qty: 20000n,
	});

	const result = engine.trades.list("BTC_USD", 1);

	expect(result).toHaveLength(1);
	expect(result[0]).toMatchObject({ qty: 20000n });
});

test("limit above buffer cap rejected", () => {
	expect(() => engine.trades.list("BTC_USD", engine.trades.getLimit() + 1)).toThrow(
		"Invalid trade limit",
	);
});

test("trade history keeps only the newest trades within its limit", async () => {
	const original = engine.trades.getLimit();
	engine.trades.setLimit(3);

	try {
		placeOrder(engine, {
			id: crypto.randomUUID(),
			userId: "1",
			side: "SELL",
			type: "LIMIT",
			symbol: "BTC_USD",
			price: 10000n,
			qty: 5000n,
		});

		const tradeIds: string[] = [];
		for (let i = 0; i < 5; i++) {
			const order = placeOrder(engine, {
				id: crypto.randomUUID(),
				userId: "2",
				side: "BUY",
				type: "MARKET",
				symbol: "BTC_USD",
				qty: 1000n,
				price: null,
			});
			tradeIds.push(order.fills[0]!.id);
		}

		const result = engine.trades.list("BTC_USD");
		expect(result.map((trade) => trade.id)).toEqual(tradeIds.slice(2).reverse());
	} finally {
		engine.trades.setLimit(original);
	}
});
