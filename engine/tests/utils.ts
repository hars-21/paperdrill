import { createEngine, type Engine } from "../src";

export function createTestEngine(): Engine {
	const engine = createEngine({
		markets: [
			{
				symbol: "BTC_USD",
				baseAsset: "BTC",
				quoteAsset: "USD",
				pricePrecision: 2,
				qtyPrecision: 4,
			},
		],
	});

	for (const userId of ["1", "2"]) {
		engine.balance.deposit(userId, "USD", 1_000_000n);
		engine.balance.deposit(userId, "BTC", 1_000_000n);
	}

	return engine;
}

export function placeOrder(
	engine: Engine,
	input: {
		id: string;
		userId: string;
		side: "BUY" | "SELL";
		type: "LIMIT" | "MARKET";
		symbol: string;
		price: bigint | null;
		qty: bigint;
	},
) {
	return engine.order.place(input);
}

export function cancelOrder(engine: Engine, userId: string, id: string) {
	return engine.order.cancel(userId, id);
}
