import { engine } from "./engine";

const TICKER_WINDOW_MS = 24 * 60 * 60 * 1000;

export interface RawTicker {
	symbol: string;
	lastPrice: bigint | null;
	openPrice: bigint | null;
	high: bigint | null;
	low: bigint | null;
	volume: bigint;
	quoteVolume: bigint;
	timestamp: number;
}

/** Derive a 24h ticker directly from the in-memory engine trade history. */
export function getTicker(symbol: string): RawTicker {
	const now = Date.now();
	const windowStart = now - TICKER_WINDOW_MS;
	const trades = engine.trades
		.list(symbol)
		.filter((trade) => trade.createdAt >= windowStart);

	if (trades.length === 0) {
		return {
			symbol,
			lastPrice: null,
			openPrice: null,
			high: null,
			low: null,
			volume: 0n,
			quoteVolume: 0n,
			timestamp: now,
		};
	}

	let high = trades[0]!.price;
	let low = trades[0]!.price;
	let volume = 0n;
	let quoteVolume = 0n;

	for (const trade of trades) {
		if (trade.price > high) high = trade.price;
		if (trade.price < low) low = trade.price;
		volume += trade.qty;
		quoteVolume += trade.price * trade.qty;
	}

	const oldest = trades[trades.length - 1]!;
	const latest = trades[0]!;

	return {
		symbol,
		lastPrice: latest.price,
		openPrice: oldest.price,
		high,
		low,
		volume,
		quoteVolume,
		timestamp: latest.createdAt,
	};
}

export function getTickers(symbols: Iterable<string>): RawTicker[] {
	return [...symbols].map(getTicker);
}
