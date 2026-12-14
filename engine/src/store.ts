import type { Fill, InternalOrder, Market, OrderStatus, UserBalance } from "./types/domain";

let recentTradesLimit = 50;

export function getRecentTradesLimit() {
	return recentTradesLimit;
}

export function setRecentTradesLimit(limit: number) {
	recentTradesLimit = limit;
}

// --- In-memory state ---
/*
	BALANCES = {
		user1: {
			USD: {
				available: 0,
				locked: 0,
			},
			SOL: {
				available: 0,
				locked: 0,
			},
		},
		user2: {
			USD: {
				available: 0,
				locked: 0,
			},
			SOL: {
				available: 0,
				locked: 0,
			},
		},
	};
*/
export const BALANCES: Record<string, UserBalance> = {};
export const ASSETS = new Set<string>();
export const APPLIED_CREDITS = new Set<string>();

let DEPTH_UPDATE_ID = 0;

export function getDepthUpdateId() {
	return DEPTH_UPDATE_ID;
}

export function nextDepthUpdateId() {
	DEPTH_UPDATE_ID += 1;
	return DEPTH_UPDATE_ID;
}

export function setDepthUpdateId(value: number) {
	DEPTH_UPDATE_ID = value;
}

/*
	ORDERBOOK = {
		SOL_USD: {
			bids: {
				299: {
					totalQty: 10,
					orders: [
						{
							userId: "1",
							qty: 10,
							filledQty: 5,
							id: "10",
							createdAt: 1780151880075,
						},
					],
				},
			},
			asks: {
				300: {
					totalQty: 10,
					orders: [
						{
							userId: "1",
							qty: 20,
							filledQty: 3,
							id: "10",
							createdAt: 1780151880075,
						},
					],
				},
			},
		},
	};
*/
export const ORDERBOOK: Record<string, Market> = {};

/*
	ORDERS = [
		{
			userId: "796f7997-a68b-4631-bc1b-2b391a4d44c2",
			type: "LIMIT",
			side: "BUY",
			symbol: "SOL_USD",
			price: 50,
			qty: 2,
			id: "81dbd809-d762-4d34-9a86-2fdd635f917a",
			filledQty: 0,
			status: "OPEN",
			createdAt: 1780151880075,
		},
	];
*/
export const ORDERS = new Map<string, InternalOrder>();

export const ARCHIVED_ORDERS = new Map<string, OrderStatus>();

/*
	RECENT_TRADES = {
		SOL_USD: [
			{
				id: "a4c96039-ba36-4491-8530-263c1e69f02e",
				symbol: "SOL_USD",
				price: 50,
				qty: 10,
				buyOrderId: "81dbd809-d762-4d34-9a86-2fdd635f917a",
				sellOrderId: "9f592d5c-1856-4b72-9bcb-c19ef34408f9",
				isBuyerMaker: true,
				createdAt: 1782032853506,
			},
		],
	};
*/
export const RECENT_TRADES: Record<string, Fill[]> = {};

export function recordFill(fill: Fill) {
	const trades = (RECENT_TRADES[fill.symbol] ??= []);
	trades.push(fill);

	if (trades.length > recentTradesLimit) {
		trades.splice(0, trades.length - recentTradesLimit);
	}
}

export function resetState() {
	for (const symbol of Object.keys(ORDERBOOK)) delete ORDERBOOK[symbol];
	for (const symbol of Object.keys(RECENT_TRADES)) delete RECENT_TRADES[symbol];
	for (const userId of Object.keys(BALANCES)) delete BALANCES[userId];
	APPLIED_CREDITS.clear();
	ASSETS.clear();
	ORDERS.clear();
	ARCHIVED_ORDERS.clear();
	DEPTH_UPDATE_ID = 0;
}
