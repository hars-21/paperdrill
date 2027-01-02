import type { Fill, OrderRecord } from "./domain";

export interface OrderEvent {
	type: "order.created" | "order.filled" | "order.partially_filled" | "order.cancelled";
	order: OrderRecord;
}

export interface FillEvent {
	type: "fill.created";
	fill: Fill;
}

export interface DepthChange {
	symbol: string;
	side: "bids" | "asks";
	price: bigint;
	qty: bigint;
	revision: number;
}

export interface DepthEvent extends DepthChange {
	type: "depth.changed";
}

export type BalanceChangeReason =
	| "initialized"
	| "deposited"
	| "order.locked"
	| "order.released"
	| "fill.settled";

export interface BalanceChangedEvent {
	type: "balance.changed";
	userId: string;
	asset: string;
	available: bigint;
	locked: bigint;
	deltaAvailable: bigint;
	deltaLocked: bigint;
	reason: BalanceChangeReason;
	referenceId: string | null;
	symbol: string | null;
	occurredAt: number;
}

export type EngineEvent = OrderEvent | FillEvent | DepthEvent | BalanceChangedEvent;
