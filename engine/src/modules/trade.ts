import type { MarketsModule } from "./market";
import type { Fill } from "../types/domain";

export function createTrades({ markets, limit = 100 }: { markets: MarketsModule; limit?: number }) {
	const trades = new Map<string, Fill[]>();
	let historyLimit = limit;

	function getLimit() {
		return historyLimit;
	}

	function setLimit(next: number) {
		if (next <= 0) throw new Error("Trade limit must be positive");
		historyLimit = next;
	}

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

	function list(symbol: string, limit?: number): Fill[] {
		markets.get(symbol);
		if (limit !== undefined && (!Number.isInteger(limit) || limit <= 0 || limit > historyLimit)) {
			throw new Error("Invalid trade limit");
		}

		const history = trades.get(symbol) ?? [];
		return history.toReversed().slice(0, limit ?? history.length);
	}

	return {
		record,
		list,
		getLimit,
		setLimit,
		reset() {
			trades.clear();
		},
	};
}

export type TradesModule = ReturnType<typeof createTrades>;
