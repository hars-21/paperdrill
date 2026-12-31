function positiveInteger(name: string, fallback: number, max = Infinity): number {
	const value = Number(process.env[name] ?? fallback);
	if (!Number.isInteger(value) || value <= 0 || value > max) {
		throw new Error(`${name} must be a positive integer${max < Infinity ? ` up to ${max}` : ""}`);
	}
	return value;
}

export const config = {
	engineOrders: positiveInteger("ENGINE_ORDERS", 100_000),
	httpConcurrency: positiveInteger("HTTP_CONCURRENCY", 50),
	unmatchedOrders: positiveInteger("UNMATCHED_ORDERS", 10_000),
	// The upper limits come from the starter liquidity: 1 BTC and 1 ETH at the best ask.
	matchedOrders: positiveInteger("MATCHED_ORDERS", 5_000, 10_000),
	sweepOrders: positiveInteger("SWEEP_ORDERS", 1_000, 1_000),
	wsConnections: positiveInteger("WS_CONNECTIONS", 500),
	wsUpdates: positiveInteger("WS_UPDATES", 20),
};
