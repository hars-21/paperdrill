import type { ResolvedMarket } from "./db";
import type { CommandWriter } from "./engine";
import { orderLock } from "./locks";
import { logger } from "./logger";
import type { MakerState } from "./state";

export interface ResetBookDeps {
	markets: ResolvedMarket[];
	state: MakerState;
	writer: Pick<CommandWriter, "cancelOrder">;
}

export async function clearStaleOrders({ markets, state, writer }: ResetBookDeps): Promise<number> {
	const marketBySymbol = new Map(markets.map((market) => [market.symbol, market]));
	let cancelled = 0;

	for (const order of state.activeOrders()) {
		const market = marketBySymbol.get(order.symbol);
		if (!market || market.userId !== order.userId) continue;

		try {
			await writer.cancelOrder({ userId: order.userId, id: order.id });
			// Release locally so the first seed can reuse these funds before the
			// engine's balance.changed events arrive.
			const lock = orderLock(market, order);
			state.release(order.userId, market.baseAsset, lock.base);
			state.release(order.userId, market.quoteAsset, lock.quote);
			state.forget(order.id);
			cancelled++;
		} catch (err) {
			logger.error("Startup cancel failed", err, {
				symbol: order.symbol,
				orderId: order.id,
			});
		}
	}

	return cancelled;
}
