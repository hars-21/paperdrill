import type { Fill } from "../../../../engine/src/types/domain";
import { engine } from "./engine";

export const CANDLE_INTERVALS = ["1m", "5m", "15m", "30m", "1H", "4H", "1D"] as const;
export type CandleInterval = (typeof CANDLE_INTERVALS)[number];

const INTERVAL_MS: Record<CandleInterval, number> = {
	"1m": 60 * 1000,
	"5m": 5 * 60 * 1000,
	"15m": 15 * 60 * 1000,
	"30m": 30 * 60 * 1000,
	"1H": 60 * 60 * 1000,
	"4H": 4 * 60 * 60 * 1000,
	"1D": 24 * 60 * 60 * 1000,
};

export interface RawCandle {
	time: number;
	symbol: string;
	open: bigint;
	high: bigint;
	low: bigint;
	close: bigint;
	volume: bigint;
}

const MINUTE_MS = INTERVAL_MS["1m"];
const MAX_OPEN_CANDLES = 1000;
const openCandles = new Map<string, RawCandle>();

/** Build oldest-first OHLCV candles directly from the engine's recent trade history. */
export function buildCandles(symbol: string, interval: CandleInterval): RawCandle[] {
	const intervalMs = INTERVAL_MS[interval];
	const trades = engine.trade.list(symbol);
	const buckets = new Map<number, RawCandle>();

	for (let i = trades.length - 1; i >= 0; i--) {
		const fill = trades[i]!;
		const time = fill.createdAt - (fill.createdAt % intervalMs);
		const candle = buckets.get(time);

		if (!candle) {
			buckets.set(time, {
				time,
				symbol,
				open: fill.price,
				high: fill.price,
				low: fill.price,
				close: fill.price,
				volume: fill.qty,
			});
		} else {
			if (fill.price > candle.high) candle.high = fill.price;
			if (fill.price < candle.low) candle.low = fill.price;
			candle.close = fill.price;
			candle.volume += fill.qty;
		}
	}

	return [...buckets.values()].sort((a, b) => a.time - b.time);
}

/** Maintain the current 1-minute candle for live WebSocket updates on every fill. */
export function deriveCandle(fill: Fill): RawCandle {
	const bucket = fill.createdAt - (fill.createdAt % MINUTE_MS);
	const key = `${fill.symbol}_${bucket}`;
	const current = openCandles.get(key);

	if (current) {
		if (fill.price > current.high) current.high = fill.price;
		if (fill.price < current.low) current.low = fill.price;
		current.close = fill.price;
		current.volume += fill.qty;
		return current;
	}

	if (openCandles.size >= MAX_OPEN_CANDLES) {
		const oldest = openCandles.keys().next().value;
		if (oldest !== undefined) openCandles.delete(oldest);
	}

	const candle: RawCandle = {
		time: bucket,
		symbol: fill.symbol,
		open: fill.price,
		high: fill.price,
		low: fill.price,
		close: fill.price,
		volume: fill.qty,
	};
	openCandles.set(key, candle);
	return candle;
}

export function resetCandles() {
	openCandles.clear();
}
