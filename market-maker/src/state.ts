import type { MakerSnapshot, SnapshotBalance } from "./db";
import type { EngineEventRecord, MakerBalance, MakerOrder } from "./types";

export function balanceKey(userId: string, asset: string) {
	return `${userId}:${asset}`;
}

function isActive(order: MakerOrder): boolean {
	return order.status === "OPEN" || order.status === "PARTIALLY_FILLED";
}

function refreshKey(userId: string, symbol: string) {
	return `${userId}:${symbol}`;
}

export class MakerState {
	private readonly orders = new Map<string, MakerOrder>();
	private readonly balances = new Map<string, MakerBalance>();
	private readonly lastRefreshes = new Map<string, number>();

	constructor(private readonly ownerUserIds: ReadonlySet<string>) {}

	apply(record: EngineEventRecord): void {
		if (record.version !== 1) return;

		const event = record.event;

		switch (event.type) {
			case "order.created":
			case "order.partially_filled":
				if (!this.ownerUserIds.has(event.order.userId)) return;
				this.orders.set(event.order.id, { ...event.order });
				return;
			case "order.filled":
			case "order.cancelled":
				// Deleting an unknown id is harmless and also clears orders that
				// were placed before this process started.
				this.orders.delete(event.order.id);
				return;
			case "balance.changed":
				if (!this.ownerUserIds.has(event.userId)) return;
				this.balances.set(balanceKey(event.userId, event.asset), {
					available: event.available,
					locked: event.locked,
				});
				return;
			default:
				return;
		}
	}

	restore(snapshot: MakerSnapshot): void {
		for (const balance of snapshot.balances) {
			if (!this.ownerUserIds.has(balance.userId)) continue;
			this.setBalance(balance);
		}

		for (const order of snapshot.orders) {
			if (!this.ownerUserIds.has(order.userId)) continue;
			this.track(order);
		}
	}

	track(order: MakerOrder): void {
		if (!this.ownerUserIds.has(order.userId)) return;
		this.orders.set(order.id, { ...order });
	}

	setBalance(balance: SnapshotBalance): void {
		this.balances.set(balanceKey(balance.userId, balance.asset), {
			available: balance.available,
			locked: balance.locked,
		});
	}

	shouldRefresh(userId: string, symbol: string, intervalMs: number, now: number): boolean {
		if (intervalMs <= 0) return false;

		const last = this.lastRefreshes.get(refreshKey(userId, symbol));
		return last === undefined || now - last >= intervalMs;
	}

	markRefreshed(userId: string, symbol: string, now: number): void {
		this.lastRefreshes.set(refreshKey(userId, symbol), now);
	}

	activeOrders(): MakerOrder[] {
		return [...this.orders.values()].filter(isActive);
	}

	ordersFor(userId: string, symbol: string): MakerOrder[] {
		return this.activeOrders().filter(
			(order) => order.userId === userId && order.symbol === symbol,
		);
	}

	forget(orderId: string): void {
		this.orders.delete(orderId);
	}

	balance(userId: string, asset: string): MakerBalance {
		return this.balances.get(balanceKey(userId, asset)) ?? { available: 0n, locked: 0n };
	}

	credit(userId: string, asset: string, amount: bigint): void {
		const key = balanceKey(userId, asset);
		const current = this.balances.get(key) ?? { available: 0n, locked: 0n };
		this.balances.set(key, { ...current, available: current.available + amount });
	}

	reserve(userId: string, asset: string, amount: bigint): void {
		if (amount <= 0n) return;

		const key = balanceKey(userId, asset);
		const current = this.balances.get(key) ?? { available: 0n, locked: 0n };
		this.balances.set(key, {
			available: current.available > amount ? current.available - amount : 0n,
			locked: current.locked + amount,
		});
	}

	release(userId: string, asset: string, amount: bigint): void {
		if (amount <= 0n) return;

		const key = balanceKey(userId, asset);
		const current = this.balances.get(key) ?? { available: 0n, locked: 0n };
		this.balances.set(key, {
			available: current.available + amount,
			locked: current.locked > amount ? current.locked - amount : 0n,
		});
	}

	get orderCount(): number {
		return this.orders.size;
	}
}
