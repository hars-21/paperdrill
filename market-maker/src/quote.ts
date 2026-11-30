import { applyBps, clamp, scaledDown, toNumber } from "./decimal";
import type { MakerOrder, OrderSide } from "./types";

export interface QuoteMarket {
	symbol: string;
	pricePrecision: number;
	qtyPrecision: number;
	levelsPerSide: number;
	churnPerSide: number;
	spreadBps: number;
	levelStepBps: number;
	priceJitterBps: number;
	qtyJitterPct: number;
	maxOrderNotional: number;
}

export interface AvailableBalances {
	base: number;
	quote: number;
}

export interface Quote {
	level: number;
	side: OrderSide;
	priceScaled: bigint;
	qtyScaled: bigint;
}

export interface ChurnSelection {
	cancel: MakerOrder[];
	createLevels: Record<OrderSide, number[]>;
}

export function jitterAnchorScaled(
	anchorScaled: bigint,
	maxJitterBps: number,
	rng: () => number = Math.random,
): bigint {
	if (maxJitterBps <= 0) return anchorScaled;
	return applyBps(anchorScaled, Math.round((rng() * 2 - 1) * maxJitterBps));
}

export function jitterNotional(
	maxNotional: number,
	maxJitterPct: number,
	rng: () => number = Math.random,
): number {
	if (maxNotional <= 0) return 0;
	const factor = 1 - clamp(rng(), 0, 1) * clamp(maxJitterPct, 0, 1);
	return maxNotional * Math.max(0.05, factor);
}

function numberSafe(value: number): number {
	return Number.isFinite(value) && value > 0 ? value : 0;
}

export function buildLadder(
	market: QuoteMarket,
	anchorScaled: bigint,
	available: AvailableBalances,
	rng: () => number = Math.random,
	fundedLevels = market.levelsPerSide,
): Quote[] {
	if (anchorScaled <= 0n || market.levelsPerSide <= 0 || fundedLevels <= 0) return [];

	const anchor = jitterAnchorScaled(anchorScaled, market.priceJitterBps, rng);
	const anchorPrice = numberSafe(toNumber(anchor, market.pricePrecision));
	if (anchorPrice <= 0) return [];

	// Spend the same capped budget on each side so depth stays balanced even
	// when one asset is scarce. Replacement cycles pass only the funds released
	// by the orders they are about to cancel.
	const budget = Math.min(available.quote, available.base * anchorPrice) / fundedLevels;
	const maxNotional = Math.min(market.maxOrderNotional, budget);
	if (maxNotional <= 0) return [];

	const halfSpread = Math.max(1, Math.trunc(market.spreadBps / 2));
	const quotes: Quote[] = [];

	for (let level = 0; level < market.levelsPerSide; level++) {
		const distance = Math.max(1, halfSpread + level * market.levelStepBps);
		const bid = applyBps(anchor, -distance);
		const ask = applyBps(anchor, distance);
		const bidPrice = numberSafe(toNumber(bid, market.pricePrecision));
		const askPrice = numberSafe(toNumber(ask, market.pricePrecision));
		if (bidPrice <= 0 || askPrice <= 0) continue;

		const notional = jitterNotional(maxNotional, market.qtyJitterPct, rng);
		const buyQty = scaledDown(notional / bidPrice, market.qtyPrecision);
		const sellQty = scaledDown(notional / askPrice, market.qtyPrecision);

		if (buyQty > 0n) quotes.push({ level, side: "BUY", priceScaled: bid, qtyScaled: buyQty });
		if (sellQty > 0n) quotes.push({ level, side: "SELL", priceScaled: ask, qtyScaled: sellQty });
	}

	return quotes;
}

function sortByPrice(side: OrderSide, orders: MakerOrder[]): MakerOrder[] {
	return [...orders].sort((a, b) => {
		const left = a.price ?? 0n;
		const right = b.price ?? 0n;
		return side === "BUY" ? Number(right - left) : Number(left - right);
	});
}

function sampleIndexes(length: number, count: number, rng: () => number): number[] {
	if (length <= 0 || count <= 0) return [];

	const pool = Array.from({ length }, (_, index) => index);
	const take = Math.min(count, length);

	for (let index = 0; index < take; index++) {
		const offset = Math.floor(clamp(rng(), 0, 0.999_999_999) * (length - index));
		const swap = index + offset;
		[pool[index], pool[swap]] = [pool[swap]!, pool[index]!];
	}

	return pool.slice(0, take);
}

export function selectChurn(
	market: QuoteMarket,
	openOrders: MakerOrder[],
	rng: () => number = Math.random,
): ChurnSelection {
	const active = openOrders.filter(
		(order) => order.status === "OPEN" || order.status === "PARTIALLY_FILLED",
	);
	const selection: ChurnSelection = { cancel: [], createLevels: { BUY: [], SELL: [] } };

	for (const side of ["BUY", "SELL"] as const) {
		const orders = sortByPrice(
			side,
			active.filter((order) => order.side === side),
		);
		const withinTarget = Math.min(orders.length, market.levelsPerSide);
		const churn = sampleIndexes(withinTarget, market.churnPerSide, rng);
		const extras = Array.from(
			{ length: Math.max(0, orders.length - market.levelsPerSide) },
			(_, index) => market.levelsPerSide + index,
		);
		const cancelIndexes = [...new Set([...churn, ...extras])].sort((a, b) => a - b);

		for (const index of cancelIndexes) {
			const order = orders[index];
			if (order) selection.cancel.push(order);
		}

		const levels = new Set<number>();
		for (const index of cancelIndexes) {
			if (index < market.levelsPerSide) levels.add(index);
		}
		for (let level = orders.length; level < market.levelsPerSide; level++) levels.add(level);
		selection.createLevels[side] = [...levels].sort((a, b) => a - b);
	}

	return selection;
}

export function quotesForLevels(ladder: Quote[], selection: ChurnSelection): Quote[] {
	const byLevel = new Map<string, Quote>();
	for (const quote of ladder) byLevel.set(`${quote.side}:${quote.level}`, quote);

	const quotes: Quote[] = [];
	for (const side of ["BUY", "SELL"] as const) {
		for (const level of selection.createLevels[side]) {
			const quote = byLevel.get(`${side}:${level}`);
			if (quote) quotes.push(quote);
		}
	}

	return quotes;
}
