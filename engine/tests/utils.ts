import { ASSETS, BALANCES, ORDERBOOK, RECENT_TRADES, resetState as clearState } from "../src/store";
import { createOrderHandler } from "../src/handlers/createOrder";
import { cancelOrderHandler } from "../src/handlers/cancelOrder";

export function resetState() {
	clearState();
	ASSETS.add("BTC");
	ASSETS.add("USD");

	ORDERBOOK.BTC_USD = {
		baseAsset: "BTC",
		quoteAsset: "USD",
		pricePrecision: 2,
		qtyPrecision: 4,
		bestBid: null,
		bestAsk: null,
		bids: new Map(),
		asks: new Map(),
	};

	BALANCES["1"] = {
		USD: { available: 1000000n, locked: 0n },
		BTC: { available: 1000000n, locked: 0n },
	};

	BALANCES["2"] = {
		USD: { available: 1000000n, locked: 0n },
		BTC: { available: 1000000n, locked: 0n },
	};

	RECENT_TRADES.BTC_USD = [];
}

export async function placeOrder(input: {
	id: string;
	userId: string;
	side: "BUY" | "SELL";
	type: "LIMIT" | "MARKET";
	symbol: string;
	price: bigint | null;
	qty: bigint;
}) {
	return createOrderHandler(input);
}

export async function cancelOrder(userId: string, id: string) {
	return cancelOrderHandler({ userId, id });
}
