import { expect, test } from "bun:test";
import { engine } from "../src/lib/engine";
import { getTicker, getTickers } from "../src/lib/ticker";
import { marketStore } from "../src/store/market";
import { bigintReplacer } from "../src/utils/convert";
import { formatTicker } from "../src/utils/formatter";

const market = {
	symbol: "BTC_USD",
	baseAsset: "BTC",
	quoteAsset: "USD",
	pricePrecision: 2,
	qtyPrecision: 4,
};

function submit(id: string, userId: string, side: "BUY" | "SELL", price: string) {
	return engine.orders.submit({
		id,
		userId,
		side,
		type: "LIMIT",
		symbol: "BTC_USD",
		price,
		qty: "10000",
	});
}

test("ticker derives 24h stats from engine trades without redis", () => {
	marketStore.set(market.symbol, market);
	engine.configure([market]);
	engine.balances.setBalance("buyer", "USD", { available: 1_000_000n, locked: 0n });
	engine.balances.setBalance("seller", "BTC", { available: 100_000n, locked: 0n });

	const empty = getTicker(market.symbol);
	expect(empty.lastPrice).toBeNull();
	expect(empty.volume).toBe(0n);
	expect(formatTicker(empty).lastPrice).toBeNull();

	submit("buy-1", "buyer", "BUY", "10000");
	submit("sell-1", "seller", "SELL", "10000");
	submit("buy-2", "buyer", "BUY", "11000");
	submit("sell-2", "seller", "SELL", "11000");

	const ticker = getTicker(market.symbol);
	expect(ticker.lastPrice).toBe(11000n);
	expect(ticker.openPrice).toBe(10000n);
	expect(ticker.high).toBe(11000n);
	expect(ticker.low).toBe(10000n);
	expect(ticker.volume).toBe(20000n);
	expect(ticker.quoteVolume).toBe(210_000_000n);

	expect(getTickers(marketStore.keys())).toHaveLength(1);
	expect(formatTicker(ticker)).toMatchObject({
		event: "ticker",
		symbol: "BTC_USD",
		lastPrice: "110.00",
		openPrice: "100.00",
		priceChange: "+10.00",
		priceChangePercent: 10,
	});
});

test("bigintReplacer serializes bigints as decimal strings", () => {
	expect(JSON.stringify({ qty: 10000n }, bigintReplacer)).toBe('{"qty":"10000"}');
});
