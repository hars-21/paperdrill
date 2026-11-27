import { expect, test } from "bun:test";
import { applyBps } from "../src/decimal";
import {
	buildLadder,
	inventorySkewBps,
	jitterAnchorScaled,
	jitterQtyScaled,
	planRequotes,
	type QuoteMarket,
} from "../src/quote";
import type { MakerOrder } from "../src/types";

const anchor = 6_750_025n; // 67500.25

const market: QuoteMarket = {
	symbol: "BTC_USD",
	pricePrecision: 2,
	qtyPrecision: 4,
	levelsPerSide: 3,
	spreadBps: 20,
	levelStepBps: 10,
	driftBps: 8,
	maxSkewBps: 30,
	staleOrderMs: 30_000,
	maxOrderNotional: 100,
	maxInventoryNotional: 400,
};

const now = 1_000_000;

function order(overrides: Partial<MakerOrder> = {}): MakerOrder {
	return {
		id: "order-1",
		userId: "service-1",
		side: "BUY",
		type: "LIMIT",
		symbol: "BTC_USD",
		price: applyBps(anchor, -10),
		qty: 15n,
		filledQty: 0n,
		status: "OPEN",
		createdAt: now - 1_000,
		...overrides,
	};
}

test("ladder keeps bids below and asks above the anchor", () => {
	const ladder = buildLadder(market, anchor, { base: 10, quote: 10_000 });
	const bids = ladder.filter((q) => q.side === "BUY");
	const asks = ladder.filter((q) => q.side === "SELL");

	expect(ladder).toHaveLength(6);
	expect(bids.every((q) => q.priceScaled < anchor)).toBe(true);
	expect(asks.every((q) => q.priceScaled > anchor)).toBe(true);
	expect(bids[0]!.priceScaled).toBeGreaterThan(bids[1]!.priceScaled);
	expect(asks[0]!.priceScaled).toBeLessThan(asks[1]!.priceScaled);
	expect(ladder.every((q) => q.qtyScaled > 0n)).toBe(true);
});

test("order size respects the notional cap", () => {
	const ladder = buildLadder(market, anchor, { base: 10, quote: 10_000 });
	for (const quote of ladder) {
		const notional = Number(quote.priceScaled * quote.qtyScaled) / 10 ** 6;
		expect(notional).toBeLessThanOrEqual(market.maxOrderNotional + 1);
	}
});

test("holding more base skews quotes lower to shed inventory", () => {
	// Half of the inventory target is the neutral base position (about 200 USD).
	const neutralBase = 200 / 67_500.25;
	const neutral = buildLadder(market, anchor, { base: neutralBase, quote: 10_000 });
	const longBase = buildLadder(market, anchor, { base: 2, quote: 10_000 });

	expect(inventorySkewBps(anchor, { base: 2, quote: 10_000 }, market)).toBeGreaterThan(0);
	expect(longBase.find((q) => q.side === "SELL")!.priceScaled).toBeLessThan(
		neutral.find((q) => q.side === "SELL")!.priceScaled,
	);
	expect(longBase.find((q) => q.side === "BUY")!.priceScaled).toBeLessThan(
		neutral.find((q) => q.side === "BUY")!.priceScaled,
	);
});

test("an aligned, fresh order is left alone", () => {
	const ladder = buildLadder(market, anchor, { base: 0, quote: 10_000 });
	const bestBid = ladder.find((q) => q.side === "BUY")!;
	const plan = planRequotes(
		market,
		[bestBid],
		[order({ price: bestBid.priceScaled, qty: bestBid.qtyScaled })],
		now,
	);

	expect(plan.cancel).toHaveLength(0);
	expect(plan.create).toHaveLength(0);
});

test("drifted, stale and extra orders are cancelled and replaced", () => {
	const ladder = buildLadder(market, anchor, { base: 0, quote: 10_000 });
	const bestBid = ladder.find((q) => q.side === "BUY")!;
	const plan = planRequotes(
		market,
		[bestBid],
		[
			order({ id: "drifted", price: applyBps(anchor, -100), qty: bestBid.qtyScaled }),
			order({ id: "stale", createdAt: now - 60_000, qty: bestBid.qtyScaled }),
			order({ id: "extra", price: applyBps(anchor, -500), qty: bestBid.qtyScaled }),
		],
		now,
	);

	expect(new Set(plan.cancel.map((o) => o.id))).toEqual(new Set(["drifted", "stale", "extra"]));
	expect(plan.create).toHaveLength(1);
	expect(plan.create[0]?.priceScaled).toBe(bestBid.priceScaled);
});

test("a partially filled order with the wrong remaining size is requoted", () => {
	const ladder = buildLadder(market, anchor, { base: 0, quote: 10_000 });
	const bestBid = ladder.find((q) => q.side === "BUY")!;
	const plan = planRequotes(
		market,
		[bestBid],
		[order({ price: bestBid.priceScaled, qty: 100n, filledQty: 90n })],
		now,
	);

	expect(plan.cancel).toHaveLength(1);
	expect(plan.create).toHaveLength(1);
});

test("missing levels are created", () => {
	const ladder = buildLadder(market, anchor, { base: 0, quote: 10_000 });
	const plan = planRequotes(market, ladder, [], now);

	expect(plan.cancel).toHaveLength(0);
	expect(plan.create).toHaveLength(ladder.length);
});

test("anchor jitter stays inside the configured basis-point band", () => {
	expect(jitterAnchorScaled(anchor, 25, () => 1)).toBe(applyBps(anchor, 25));
	expect(jitterAnchorScaled(anchor, 25, () => 0)).toBe(applyBps(anchor, -25));
	expect(jitterAnchorScaled(anchor, 0, () => 1)).toBe(anchor);
});

test("quantity jitter stays positive and inside the configured band", () => {
	expect(jitterQtyScaled(1_000n, 0.25, () => 1)).toBe(750n);
	expect(jitterQtyScaled(1_000n, 0.25, () => 0)).toBe(1_000n);
	expect(jitterQtyScaled(1_000n, 0, () => 1)).toBe(1_000n);
});

test("a forced refresh replaces every active order", () => {
	const ladder = buildLadder(market, anchor, { base: 0, quote: 10_000 });
	const open = [
		order({ id: "bid-1" }),
		order({ id: "bid-2", side: "SELL" as const, price: applyBps(anchor, 10) }),
	];

	const plan = planRequotes(market, ladder, open, now, true);

	expect(plan.cancel.map((item) => item.id)).toEqual(["bid-1", "bid-2"]);
	expect(plan.create).toHaveLength(ladder.length);
});

test("jittered quotes keep bids below asks", () => {
	const jitteredMarket = { ...market, anchorJitterBps: 25, qtyJitterPct: 0.25 };
	const ladder = buildLadder(jitteredMarket, anchor, { base: 10, quote: 10_000 }, { rng: () => 1 });

	const bestBid = Math.max(
		...ladder.filter((quote) => quote.side === "BUY").map((quote) => Number(quote.priceScaled)),
	);
	const bestAsk = Math.min(
		...ladder.filter((quote) => quote.side === "SELL").map((quote) => Number(quote.priceScaled)),
	);

	expect(bestBid).toBeLessThan(bestAsk);
});
