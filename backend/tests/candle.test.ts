import { expect, test } from "bun:test";
import { engine } from "../src/lib/engine";
import { buildCandles, deriveCandle, resetCandles } from "../src/lib/candle";
import { marketStore } from "../src/store/market";
import { formatCandles } from "../src/utils/formatter";

const market = {
	symbol: "BTC_USD",
	baseAsset: "BTC",
	quoteAsset: "USD",
	pricePrecision: 2,
	qtyPrecision: 4,
};

function submit(id: string, userId: string, side: "BUY" | "SELL", price: string, qty = "1000") {
	return engine.orders.submit({
		id,
		userId,
		side,
		type: "LIMIT",
		symbol: market.symbol,
		price,
		qty,
	});
}

test("candles are derived from engine trades and formatted as decimals", () => {
	marketStore.set(market.symbol, market);
	engine.configure([market]);
	engine.balances.setBalance("buyer", "USD", { available: 1_000_000_000_000n, locked: 0n });
	engine.balances.setBalance("seller", "BTC", { available: 1_000_000_000_000n, locked: 0n });

	expect(buildCandles(market.symbol, "1m")).toEqual([]);

	submit("sell-1", "seller", "SELL", "10000", "1000");
	submit("buy-1", "buyer", "BUY", "10000", "1000");
	submit("sell-2", "seller", "SELL", "11000", "2000");
	submit("buy-2", "buyer", "BUY", "11000", "2000");

	const candles = buildCandles(market.symbol, "1m");
	expect(candles).toHaveLength(1);
	expect(candles[0]).toMatchObject({
		symbol: market.symbol,
		open: 10000n,
		high: 11000n,
		low: 10000n,
		close: 11000n,
		volume: 3000n,
	});
	expect(formatCandles(candles)[0]).toMatchObject({
		open: "100.00",
		high: "110.00",
		low: "100.00",
		close: "110.00",
		volume: "0.3000",
	});
});

test("live candle aggregates fills in the same minute bucket", () => {
	resetCandles();
	const base = Date.now();
	const fill = (price: bigint, qty: bigint, createdAt: number) => ({
		id: crypto.randomUUID(),
		symbol: market.symbol,
		price,
		qty,
		buyOrderId: "buy",
		sellOrderId: "sell",
		buyerId: "buyer",
		sellerId: "seller",
		isBuyerMaker: true,
		createdAt,
	});

	const first = deriveCandle(fill(10000n, 1000n, base));
	const second = deriveCandle(fill(11000n, 2000n, base + 1000));
	const next = deriveCandle(fill(12000n, 500n, base + 60_000));

	expect(second).toBe(first);
	expect(first).toMatchObject({
		open: 10000n,
		high: 11000n,
		low: 10000n,
		close: 11000n,
		volume: 3000n,
	});
	expect(next.time).not.toBe(first.time);
	expect(next).toMatchObject({ open: 12000n, volume: 500n });
});
