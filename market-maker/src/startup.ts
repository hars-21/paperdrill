import type { ResolvedMarket } from "./db";
import type { CommandWriter } from "./engine";
import { logger } from "./logger";
import type { MakerState } from "./state";

export interface ResetBookDeps {
	markets: ResolvedMarket[];
	state: MakerState;
	writer: Pick<CommandWriter, "cancelOrder">;
}

export async function clearStaleOrders({ markets, state, writer }: ResetBookDeps): Promise<number> {
	const userBySymbol = new Map(markets.map((market) => [market.symbol, market.userId]));
	let cancelled = 0;

	for (const order of state.activeOrders()) {
		if (userBySymbol.get(order.symbol) !== order.userId) continue;

		try {
			await writer.cancelOrder({ userId: order.userId, id: order.id });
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
