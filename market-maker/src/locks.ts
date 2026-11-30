import { scaleFactor } from "./decimal";
import type { Quote } from "./quote";
import type { MakerOrder } from "./types";

export interface LockMarket {
	qtyPrecision: number;
}

export interface LockedAmounts {
	base: bigint;
	quote: bigint;
}

export const NO_LOCK: LockedAmounts = { base: 0n, quote: 0n };

export function orderLock(market: LockMarket, order: MakerOrder): LockedAmounts {
	const remaining = order.qty - order.filledQty;
	if (remaining <= 0n) return NO_LOCK;

	if (order.side === "SELL") return { base: remaining, quote: 0n };
	if (order.price === null || order.price <= 0n) return NO_LOCK;

	return {
		base: 0n,
		quote: (order.price * remaining) / scaleFactor(market.qtyPrecision),
	};
}

export function quoteLock(market: LockMarket, quote: Quote): LockedAmounts {
	if (quote.side === "SELL") return { base: quote.qtyScaled, quote: 0n };

	return {
		base: 0n,
		quote: (quote.priceScaled * quote.qtyScaled) / scaleFactor(market.qtyPrecision),
	};
}

export function sumLocks(market: LockMarket, orders: MakerOrder[]): LockedAmounts {
	return orders.reduce<LockedAmounts>(
		(total, order) => {
			const lock = orderLock(market, order);
			return { base: total.base + lock.base, quote: total.quote + lock.quote };
		},
		{ base: 0n, quote: 0n },
	);
}
