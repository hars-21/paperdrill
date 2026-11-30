import { expect, test } from "bun:test";
import { applyBps } from "../src/decimal";
import {
	buildLadder,
	jitterAnchorScaled,
	jitterNotional,
	quotesForLevels,
	selectChurn,
	type QuoteMarket,
} from "../src/quote";
import type { MakerOrder } from "../src/types";

const anchor = 6_750_025n; // 67500.25

const market: QuoteMarket = {
	symbol: "BTC_USD",
	pricePrecision: 2,
	qtyPrecision: 4,
	levelsPerSide: 20,
	churnPerSide: 3,
	spreadBps: 20,
	levelStepBps: 6,
	priceJitterBps: 25,
	qtyJitterPct: 0.25,
	maxOrderNotional: 100,
};

function notionalOf(priceScaled: bigint, qtyScaled: bigint): number {
	return Number((priceScaled * qtyScaled) / 100n) / 10_000;
}

function order(id: string, side: "BUY" | "SELL", price: bigint, qty = 1_000n): MakerOrder {
	return {
		id,
		userId: "service-1",
		side,
		type: "LIMIT",
		symbol: market.symbol,
		price,
		qty,
		filledQty: 0n,
		status: "OPEN",
		createdAt: 1,
	};
}

function ladderOrders(): MakerOrder[] {
	const ladder = buildLadder(
		{ ...market, priceJitterBps: 0 },
		anchor,
		{ base: 2, quote: 500_000 },
		() => 0.5,
	);
	return ladder.map((quote) =>
		order(`${quote.side}-${quote.level}`, quote.side, quote.priceScaled, quote.qtyScaled),
	);
}

test("seed ladder has 20 balanced levels per side with varying sizes", () => {
	const ladder = buildLadder(market, anchor, { base: 2, quote: 500_000 }, () => 0.5);
	const bids = ladder.filter((quote) => quote.side === "BUY");
	const asks = ladder.filter((quote) => quote.side === "SELL");

	expect(bids).toHaveLength(20);
	expect(asks).toHaveLength(20);
	expect(bids.every((quote) => quote.priceScaled < anchor)).toBe(true);
	expect(asks.every((quote) => quote.priceScaled > anchor)).toBe(true);
	expect(new Set(ladder.map((quote) => quote.qtyScaled)).size).toBeGreaterThan(1);

	for (let level = 0; level < 20; level++) {
		const bid = bids.find((quote) => quote.level === level)!;
		const ask = asks.find((quote) => quote.level === level)!;
		const diff = Math.abs(
			notionalOf(bid.priceScaled, bid.qtyScaled) - notionalOf(ask.priceScaled, ask.qtyScaled),
		);
		expect(diff).toBeLessThan(notionalOf(bid.priceScaled, bid.qtyScaled) * 0.1);
	}
});

test("ladder caps each side by the smaller available budget", () => {
	const ladder = buildLadder(
		market,
		anchor,
		{ base: 0.001, quote: 200 },
		() => 0,
		3,
	);

	expect(ladder.filter((quote) => quote.side === "BUY")).toHaveLength(20);
	expect(ladder.filter((quote) => quote.side === "SELL")).toHaveLength(20);
	expect(ladder.every((quote) => notionalOf(quote.priceScaled, quote.qtyScaled) <= 23)).toBe(true);
});

test("jitter stays inside the configured bands", () => {
	expect(jitterAnchorScaled(anchor, 25, () => 1)).toBe(applyBps(anchor, 25));
	expect(jitterAnchorScaled(anchor, 25, () => 0)).toBe(applyBps(anchor, -25));
	expect(jitterAnchorScaled(anchor, 0, () => 1)).toBe(anchor);

	expect(jitterNotional(100, 0.25, () => 1)).toBe(75);
	expect(jitterNotional(100, 0.25, () => 0)).toBe(100);
	expect(jitterNotional(100, 0, () => 1)).toBe(100);
});

test("churn cancels random orders and replaces the same levels on both sides", () => {
	const selection = selectChurn(market, ladderOrders(), () => 0.5);

	expect(selection.cancel.filter((item) => item.side === "BUY")).toHaveLength(3);
	expect(selection.cancel.filter((item) => item.side === "SELL")).toHaveLength(3);
	expect(selection.createLevels.BUY).toEqual(selection.createLevels.SELL);
	expect(selection.createLevels.BUY).toHaveLength(3);

	const ladder = buildLadder(market, anchor, { base: 2, quote: 500_000 }, () => 0.5, 3);
	const quotes = quotesForLevels(ladder, selection);
	expect(quotes).toHaveLength(6);
	expect(quotes.filter((quote) => quote.side === "BUY")).toHaveLength(3);
	expect(quotes.filter((quote) => quote.side === "SELL")).toHaveLength(3);
});

test("missing levels are replenished while both sides still churn", () => {
	const orders = ladderOrders().filter((item) => !(item.id === "BUY-19" || item.id === "SELL-19"));
	const selection = selectChurn(market, orders, () => 0.5);

	expect(selection.createLevels.BUY).toHaveLength(4);
	expect(selection.createLevels.SELL).toHaveLength(4);
	expect(selection.createLevels.BUY).toContain(19);
	expect(selection.createLevels.SELL).toContain(19);
});

test("extra orders beyond the target are cancelled without extra replacements", () => {
	const orders = [
		...ladderOrders(),
		order("BUY-extra-1", "BUY", applyBps(anchor, -200)),
		order("BUY-extra-2", "BUY", applyBps(anchor, -300)),
	];
	const selection = selectChurn(market, orders, () => 0.5);

	expect(selection.cancel.filter((item) => item.id.startsWith("BUY-extra"))).toHaveLength(2);
	expect(selection.createLevels.BUY).toHaveLength(3);
	expect(selection.createLevels.BUY.every((level) => level < 20)).toBe(true);
});
