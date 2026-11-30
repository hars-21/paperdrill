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

test("startup releases cancelled order locks before the first seed", async () => {
	const state = new MakerState(new Set([owner]));
	state.setBalance({ userId: owner, asset: "BTC", available: 0n, locked: 2_500n });
	state.setBalance({ userId: owner, asset: "USD", available: 0n, locked: 1_687_506n });
	state.track(order({ id: "buy-locked" }));
	state.track(order({ id: "sell-locked", side: "SELL" }));
	const cancelled: string[] = [];

	const result = await clearStaleOrders({
		markets,
		state,
		writer: fakeWriter(cancelled),
	});

	expect(result).toBe(2);
	expect(cancelled).toEqual(["buy-locked", "sell-locked"]);
	expect(state.balance(owner, "BTC")).toEqual({ available: 2_500n, locked: 0n });
	expect(state.balance(owner, "USD")).toEqual({ available: 1_687_506n, locked: 0n });
});

test("a failed startup cancel leaves the order and its lock intact", async () => {
	const state = new MakerState(new Set([owner]));
	state.setBalance({ userId: owner, asset: "USD", available: 0n, locked: 1_687_506n });
	state.track(order());

	const result = await clearStaleOrders({
		markets,
		state,
		writer: fakeWriter([], new Set(["order-1"])),
	});

	expect(result).toBe(0);
	expect(state.activeOrders()).toHaveLength(1);
	expect(state.balance(owner, "USD")).toEqual({ available: 0n, locked: 1_687_506n });
});
