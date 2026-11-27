import { ensureFunds, type FundableMarket } from "./funding";
import type { CommandWriter } from "./engine";
import { logger } from "./logger";
import { buildLadder, planRequotes, type Quote } from "./quote";
import type { MakerState } from "./state";
import type { MakerOrder } from "./types";
import { scaleFactor, toNumber } from "./decimal";

export interface MarketRunnerDeps {
	market: FundableMarket;
	userId: string;
	anchorScaled: bigint;
	maxTopUpNotional: number;
	writer: CommandWriter;
	state: MakerState;
	now?: number;
	rng?: () => number;
}

interface LockedAmounts {
	base: bigint;
	quote: bigint;
}

const NO_LOCK: LockedAmounts = { base: 0n, quote: 0n };

function orderLock(market: FundableMarket, order: MakerOrder): LockedAmounts {
	const remaining = order.qty - order.filledQty;
	if (remaining <= 0n) return NO_LOCK;

	if (order.side === "SELL") return { base: remaining, quote: 0n };
	if (order.price === null || order.price <= 0n) return NO_LOCK;

	return {
		base: 0n,
		quote: (order.price * remaining) / scaleFactor(market.qtyPrecision),
	};
}

function quoteLock(market: FundableMarket, quote: Quote): LockedAmounts {
	if (quote.side === "SELL") return { base: quote.qtyScaled, quote: 0n };

	return {
		base: 0n,
		quote: (quote.priceScaled * quote.qtyScaled) / scaleFactor(market.qtyPrecision),
	};
}

function sumLocks(market: FundableMarket, orders: MakerOrder[]): LockedAmounts {
	return orders.reduce<LockedAmounts>(
		(total, order) => {
			const lock = orderLock(market, order);
			return { base: total.base + lock.base, quote: total.quote + lock.quote };
		},
		{ base: 0n, quote: 0n },
	);
}

export async function runMarketCycle({
	market,
	userId,
	anchorScaled,
	maxTopUpNotional,
	writer,
	state,
	now = Date.now(),
	rng = Math.random,
}: MarketRunnerDeps): Promise<{ cancelled: number; created: number }> {
	await ensureFunds({ market, userId, anchorScaled, state, writer, maxTopUpNotional });

	const force = state.shouldRefresh(userId, market.symbol, market.refreshAllMs ?? 0, now);
	const openOrders = state.ordersFor(userId, market.symbol);
	// A forced refresh cancels every open order, so those locked funds are
	// available for the replacement ladder in this same cycle.
	const released = force ? sumLocks(market, openOrders) : NO_LOCK;
	const base = state.balance(userId, market.baseAsset);
	const quote = state.balance(userId, market.quoteAsset);
	const available = {
		base: toNumber(base.available + released.base, market.qtyPrecision),
		quote: toNumber(quote.available + released.quote, market.pricePrecision),
	};

	const ladder = buildLadder(market, anchorScaled, available, { rng });
	const plan = planRequotes(market, ladder, openOrders, now, force);
	if (force) state.markRefreshed(userId, market.symbol, now);

	let cancelled = 0;
	for (const order of plan.cancel) {
		try {
			await writer.cancelOrder({ userId, id: order.id });
			const lock = orderLock(market, order);
			state.release(userId, market.baseAsset, lock.base);
			state.release(userId, market.quoteAsset, lock.quote);
			state.forget(order.id);
			cancelled++;
		} catch (err) {
			logger.error("Cancel failed", err, { symbol: market.symbol, orderId: order.id });
		}
	}

	let created = 0;
	for (const ladderQuote of plan.create) {
		const id = crypto.randomUUID();
		try {
			await writer.createOrder({
				id,
				userId,
				symbol: market.symbol,
				side: ladderQuote.side,
				priceScaled: ladderQuote.priceScaled,
				qtyScaled: ladderQuote.qtyScaled,
			});
			// Track the quote and its lock before the engine event arrives so the
			// next cycle cannot post a duplicate ladder against the same balance.
			state.track({
				id,
				userId,
				symbol: market.symbol,
				side: ladderQuote.side,
				type: "LIMIT",
				price: ladderQuote.priceScaled,
				qty: ladderQuote.qtyScaled,
				filledQty: 0n,
				status: "OPEN",
				createdAt: now,
			});
			const lock = quoteLock(market, ladderQuote);
			state.reserve(userId, market.baseAsset, lock.base);
			state.reserve(userId, market.quoteAsset, lock.quote);
			created++;
		} catch (err) {
			logger.error("Create failed", err, { symbol: market.symbol, orderId: id });
		}
	}

	return { cancelled, created };
}
