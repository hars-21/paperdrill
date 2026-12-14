import { beforeEach, expect, test } from "bun:test";
import { dispatch, initMarkets, resetState } from "../src";

beforeEach(() => {
	resetState();
	initMarkets([
		{
			symbol: "BTC_USD",
			baseAsset: "BTC",
			quoteAsset: "USD",
			pricePrecision: 2,
			qtyPrecision: 4,
		},
	]);
});

test("dispatch returns results and domain events without external infrastructure", async () => {
	const deposit = await dispatch({
		type: "create_deposit",
		payload: { userId: "buyer", asset: "USD", amount: 1000000n },
	});

	expect(deposit.events.map((event) => event.type)).toEqual(["balance.changed"]);

	const sellerDeposit = await dispatch({
		type: "create_deposit",
		payload: { userId: "seller", asset: "BTC", amount: 100000n },
	});
	expect(sellerDeposit.events.map((event) => event.type)).toEqual(["balance.changed"]);

	const sell = await dispatch({
		type: "create_order",
		payload: {
			id: "sell-1",
			userId: "seller",
			type: "LIMIT",
			side: "SELL",
			symbol: "BTC_USD",
			price: 10000n,
			qty: 50000n,
		},
	});

	expect(sell.events.map((event) => event.type)).toEqual(["balance.changed", "order.created"]);


	const buy = await dispatch({
		type: "create_order",
		payload: {
			id: "buy-1",
			userId: "buyer",
			type: "LIMIT",
			side: "BUY",
			symbol: "BTC_USD",
			price: 10000n,
			qty: 50000n,
		},
	});

	expect(buy.result).toMatchObject({ status: "FILLED", filledQty: 50000n });
	expect(buy.events.filter((event) => event.type === "fill.created")).toHaveLength(1);
	expect(buy.events.filter((event) => event.type === "balance.changed")).toHaveLength(5);

	const depth = await dispatch({ type: "get_depth", payload: { symbol: "BTC_USD" } });
	expect(depth.result).toMatchObject({ bids: [], asks: [], lastUpdateId: 2 });
	expect(depth.events).toEqual([]);
});

test("event log does not leak events between commands", async () => {
	await dispatch({
		type: "create_deposit",
		payload: { userId: "buyer", asset: "USD", amount: 1000n },
	});

	const balance = await dispatch({
		type: "get_user_balance",
		payload: { userId: "buyer" },
	});

	expect(balance.events).toEqual([]);
});
