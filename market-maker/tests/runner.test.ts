import { expect, test } from "bun:test";
import type { CommandWriter } from "../src/engine";
import type { FundableMarket } from "../src/funding";
import { runMarketCycle } from "../src/runner";
import { MakerState } from "../src/state";

const anchor = 6_750_025n;
const userId = "service-1";

const market: FundableMarket = {
	symbol: "BTC_USD",
	baseAsset: "BTC",
	quoteAsset: "USD",
	pricePrecision: 2,
	qtyPrecision: 4,
	levelsPerSide: 2,
	churnPerSide: 1,
	spreadBps: 20,
	levelStepBps: 6,
	priceJitterBps: 25,
	qtyJitterPct: 0.25,
	maxOrderNotional: 100,
};

interface CreatedOrder {
	side: string;
	price: string;
	qty: string;
}

interface Calls {
	creates: CreatedOrder[];
	cancels: string[];
	deposits: { asset: string; amount: string }[];
}

function fakeWriter(calls: Calls): CommandWriter {
	return {
		createOrder: async (input) => {
			calls.creates.push({
				side: input.side,
				price: input.priceScaled.toString(),
				qty: input.qtyScaled.toString(),
			});
			return "1-0";
		},
		cancelOrder: async (input) => {
			calls.cancels.push(input.id);
			return "1-0";
		},
		deposit: async (input) => {
			calls.deposits.push({ asset: input.asset, amount: input.amountScaled.toString() });
			return "1-0";
		},
	};
}

function emptyCalls(): Calls {
	return { creates: [], cancels: [], deposits: [] };
}

function notionalOf(order: CreatedOrder): number {
	return Number((BigInt(order.price) * BigInt(order.qty)) / 100n) / 10_000;
}

function fundedState(): MakerState {
	const state = new MakerState(new Set([userId]));
	state.credit(userId, "BTC", 20_000n);
	state.credit(userId, "USD", 2_000_000n);
	return state;
}

test("startup-style first cycle seeds 20 randomized orders on each side", async () => {
	const state = fundedState();
	const calls = emptyCalls();
	const cycleMarket = { ...market, levelsPerSide: 20, churnPerSide: 3 };

	const result = await runMarketCycle({
		market: cycleMarket,
		userId,
		anchorScaled: anchor,
		maxTopUpNotional: 2_000,
		writer: fakeWriter(calls),
		state,
		now: 1_000_000,
		rng: () => 0.5,
	});

	const buys = calls.creates.filter((order) => order.side === "BUY");
	const sells = calls.creates.filter((order) => order.side === "SELL");
	const buyNotional = buys.reduce((total, order) => total + notionalOf(order), 0);
	const sellNotional = sells.reduce((total, order) => total + notionalOf(order), 0);

	expect(result).toEqual({ cancelled: 0, created: 40 });
	expect(calls.deposits).toEqual([]);
	expect(buys).toHaveLength(20);
	expect(sells).toHaveLength(20);
	expect(new Set(calls.creates.map((order) => order.qty)).size).toBeGreaterThan(1);
	expect(Math.abs(buyNotional - sellNotional) / buyNotional).toBeLessThan(0.1);
	expect(state.ordersFor(userId, market.symbol)).toHaveLength(40);
});

test("later cycles cancel and replace only a few random orders per side", async () => {
	const state = fundedState();
	const calls = emptyCalls();
	const cycleMarket = { ...market, levelsPerSide: 20, churnPerSide: 3 };
	const deps = {
		market: cycleMarket,
		userId,
		anchorScaled: anchor,
		maxTopUpNotional: 2_000,
		writer: fakeWriter(calls),
		state,
		rng: () => 0.5,
	};

	await runMarketCycle({ ...deps, now: 1_000_000 });
	calls.cancels.length = 0;
	calls.creates.length = 0;
	calls.deposits.length = 0;

	const result = await runMarketCycle({ ...deps, now: 1_002_000 });

	expect(result).toEqual({ cancelled: 6, created: 6 });
	expect(calls.cancels).toHaveLength(6);
	expect(calls.creates.filter((order) => order.side === "BUY")).toHaveLength(3);
	expect(calls.creates.filter((order) => order.side === "SELL")).toHaveLength(3);
	expect(calls.deposits).toEqual([]);
	expect(state.ordersFor(userId, market.symbol)).toHaveLength(40);
});

test("replacement quotes reuse funds locked in cancelled orders", async () => {
	const state = new MakerState(new Set([userId]));
	state.setBalance({ userId, asset: "BTC", available: 0n, locked: 1_500n });
	state.setBalance({ userId, asset: "USD", available: 0n, locked: 1_012_503n });
	state.track({
		id: "locked-buy",
		userId,
		symbol: market.symbol,
		side: "BUY",
		type: "LIMIT",
		price: anchor,
		qty: 1_500n,
		filledQty: 0n,
		status: "OPEN",
		createdAt: 0,
	});
	state.track({
		id: "locked-sell",
		userId,
		symbol: market.symbol,
		side: "SELL",
		type: "LIMIT",
		price: anchor,
		qty: 1_500n,
		filledQty: 0n,
		status: "OPEN",
		createdAt: 0,
	});
	const calls = emptyCalls();

	const result = await runMarketCycle({
		market: { ...market, levelsPerSide: 1 },
		userId,
		anchorScaled: anchor,
		maxTopUpNotional: 500,
		writer: fakeWriter(calls),
		state,
		now: 1_000_000,
		rng: () => 0.5,
	});

	expect(result).toEqual({ cancelled: 2, created: 2 });
	expect(calls.deposits).toEqual([]);
	expect(calls.creates.filter((order) => order.side === "BUY")).toHaveLength(1);
	expect(calls.creates.filter((order) => order.side === "SELL")).toHaveLength(1);
});

test("missing levels are replenished while both sides keep their target depth", async () => {
	const state = fundedState();
	state.track({
		id: "sell-0",
		userId,
		symbol: market.symbol,
		side: "SELL",
		type: "LIMIT",
		price: anchor,
		qty: 1_000n,
		filledQty: 0n,
		status: "OPEN",
		createdAt: 0,
	});
	state.track({
		id: "sell-1",
		userId,
		symbol: market.symbol,
		side: "SELL",
		type: "LIMIT",
		price: anchor,
		qty: 1_000n,
		filledQty: 0n,
		status: "OPEN",
		createdAt: 0,
	});
	const calls = emptyCalls();

	const result = await runMarketCycle({
		market,
		userId,
		anchorScaled: anchor,
		maxTopUpNotional: 500,
		writer: fakeWriter(calls),
		state,
		now: 1_000_000,
		rng: () => 0.5,
	});

	expect(result).toEqual({ cancelled: 1, created: 3 });
	expect(calls.creates.filter((order) => order.side === "BUY")).toHaveLength(2);
	expect(calls.creates.filter((order) => order.side === "SELL")).toHaveLength(1);
	expect(state.ordersFor(userId, market.symbol)).toHaveLength(4);
});

test("unfunded accounts are topped up within the configured cap", async () => {
	const state = new MakerState(new Set([userId]));
	const calls = emptyCalls();

	await runMarketCycle({
		market,
		userId,
		anchorScaled: anchor,
		maxTopUpNotional: 0.5,
		writer: fakeWriter(calls),
		state,
		now: 1_000_000,
		rng: () => 0.5,
	});

	expect(calls.deposits).toHaveLength(2);
	expect(calls.deposits.find((deposit) => deposit.asset === "BTC")?.amount).toBe("30");
	expect(calls.deposits.find((deposit) => deposit.asset === "USD")?.amount).toBe("50");
});
