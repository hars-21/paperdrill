import type { MarketModule } from "./market";
import type { Fill } from "../types/domain";

export function createTrade({
	market,
	limit = 100,
}: {
	market: MarketModule;
	limit?: number;
}) {
	const trades = new Map<string, Fill[]>();
	let historyLimit = limit;

	function record(fill: Fill) {
		let history = trades.get(fill.symbol);
		if (!history) {
			history = [];
			trades.set(fill.symbol, history);
		}
		history.push(fill);

		if (history.length > historyLimit) {
			history.splice(0, history.length - historyLimit);
		}
	}

	function list(symbol: string, limit?: number): readonly Fill[] {
		market.get(symbol);
		if (limit !== undefined && (!Number.isInteger(limit) || limit <= 0 || limit > historyLimit)) {
			throw new Error("Invalid trade limit");
		}

		const history = trades.get(symbol) ?? [];
		return history.toReversed().slice(0, limit ?? history.length);
	}

	return {
		record,
		list,
		reset() {
			trades.clear();
		},
	};
}

export type TradeModule = ReturnType<typeof createTrade>;
