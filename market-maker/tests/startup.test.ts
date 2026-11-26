import { expect, test } from "bun:test";
import type { CommandWriter } from "../src/engine";
import { clearStaleOrders } from "../src/startup";
import { MakerState } from "../src/state";
import type { MakerOrder } from "../src/types";

const owner = "service-1";
const markets = [
	{
		symbol: "BTC_USD",
		baseAsset: "BTC",
		quoteAsset: "USD",
		pricePrecision: 2,
		qtyPrecision: 4,
		userId: owner,
	},
];

function order(overrides: Partial<MakerOrder> = {}): MakerOrder {
	return {
		id: "order-1",
		userId: owner,
		side: "BUY",
		type: "LIMIT",
		symbol: "BTC_USD",
		price: 6_750_025n,
		qty: 2_500n,
		filledQty: 0n,
		status: "OPEN",
		createdAt: 1,
		...overrides,
	};
}

function fakeWriter(cancelled: string[], failFor = new Set<string>()): Pick<CommandWriter, "cancelOrder"> {
	return {
		cancelOrder: async ({ id }) => {
			if (failFor.has(id)) throw new Error("cancel rejected");
			cancelled.push(id);
			return "1-0";
		},
	};
}

test("startup cancels only active orders owned by the configured markets", async () => {
	const state = new MakerState(new Set([owner]));
	state.track(order());
	state.track(order({ id: "other-user", userId: "someone-else" }));
	state.track(order({ id: "other-market", symbol: "SOL_USD" }));
	state.track(order({ id: "closed", status: "FILLED" }));
	const cancelled: string[] = [];

	const result = await clearStaleOrders({
		markets,
		state,
		writer: fakeWriter(cancelled),
	});

	expect(result).toBe(1);
	expect(cancelled).toEqual(["order-1"]);
	expect(state.activeOrders().map((active) => active.id)).toEqual(["other-market"]);
});

test("a failed startup cancel leaves the order for the next cycle", async () => {
	const state = new MakerState(new Set([owner]));
	state.track(order());

	const result = await clearStaleOrders({
		markets,
		state,
		writer: fakeWriter([], new Set(["order-1"])),
	});

	expect(result).toBe(0);
	expect(state.activeOrders()).toHaveLength(1);
});
