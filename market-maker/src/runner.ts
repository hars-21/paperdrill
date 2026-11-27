import type { CommandWriter } from "./engine";
import { ensureFunds, type FundableMarket } from "./funding";
import { orderLock, quoteLock, sumLocks } from "./locks";
import { logger } from "./logger";
import { buildLadder, quotesForLevels, selectChurn } from "./quote";
import type { MakerState } from "./state";
import { toNumber } from "./decimal";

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

	const openOrders = state.ordersFor(userId, market.symbol);
	const selection = selectChurn(market, openOrders, rng);
	const released = sumLocks(market, selection.cancel);

	// Only funds from cancelled orders are available for replacements. Other
	// open orders still have their balances locked in the engine.
	const base = state.balance(userId, market.baseAsset);
	const quote = state.balance(userId, market.quoteAsset);
	const available = {
		base: toNumber(base.available + released.base, market.qtyPrecision),
		quote: toNumber(quote.available + released.quote, market.pricePrecision),
	};
	const fundedLevels = Math.max(
		selection.createLevels.BUY.length,
		selection.createLevels.SELL.length,
	);
	const ladder = buildLadder(market, anchorScaled, available, rng, fundedLevels);
	const createQuotes = quotesForLevels(ladder, selection);

	let cancelled = 0;
	for (const order of selection.cancel) {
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
	for (const quoteOrder of createQuotes) {
		const id = crypto.randomUUID();
		try {
			await writer.createOrder({
				id,
				userId,
				symbol: market.symbol,
				side: quoteOrder.side,
				priceScaled: quoteOrder.priceScaled,
				qtyScaled: quoteOrder.qtyScaled,
			});
			// Track the quote and its lock before the engine event arrives so the
			// next cycle cannot post another ladder against the same balance.
			state.track({
				id,
				userId,
				symbol: market.symbol,
				side: quoteOrder.side,
				type: "LIMIT",
				price: quoteOrder.priceScaled,
				qty: quoteOrder.qtyScaled,
				filledQty: 0n,
				status: "OPEN",
				createdAt: now,
			});
			const lock = quoteLock(market, quoteOrder);
			state.reserve(userId, market.baseAsset, lock.base);
			state.reserve(userId, market.quoteAsset, lock.quote);
			created++;
		} catch (err) {
			logger.error("Create failed", err, { symbol: market.symbol, orderId: id });
		}
	}

	return { cancelled, created };
}
