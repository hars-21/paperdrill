import { placeOrderSchema } from "../schema";
import type { BalanceModule } from "./balance";
import type { EventModule } from "./event";
import type { MarketModule } from "./market";
import type { BookModule } from "./book";
import type { Fill, InternalOrder, OrderRecord, OrderStatus, RestingOrder } from "../types/domain";

export interface MatchResult {
	fills: Fill[];
	finalStatus: OrderStatus;
	finalFilledQty: bigint;
	affectedOrders: RestingOrder[];
}

function computeAveragePrice(fills: Fill[]): bigint | null {
	if (fills.length === 0) return null;
	let totalValue = 0n;
	let totalQty = 0n;
	for (const fill of fills) {
		totalValue += fill.price * fill.qty;
		totalQty += fill.qty;
	}
	return totalValue / totalQty;
}

function toWireOrder(
	order: InternalOrder | RestingOrder,
	fills: Fill[],
	averagePrice: bigint | null,
): OrderRecord {
	return {
		...order,
		lockedAmount: "lockedAmount" in order ? order.lockedAmount : null,
		fills,
		averagePrice,
	};
}

export function createOrder({
	market,
	balance,
	book,
	event,
	match,
}: {
	market: MarketModule;
	balance: BalanceModule;
	book: BookModule;
	event: EventModule;
	match: (order: InternalOrder) => MatchResult;
}) {
	const orders = new Map<string, InternalOrder>();
	const archived = new Map<string, OrderRecord>();

	function archive(
		order: InternalOrder | RestingOrder,
		fills: Fill[],
		averagePrice: bigint | null,
	) {
		const record = toWireOrder(order, fills, averagePrice);
		orders.delete(order.id);
		archived.set(order.id, record);
		return record;
	}

	function place(payload: unknown): OrderRecord {
		const parsed = placeOrderSchema.safeParse(payload);
		if (!parsed.success) {
			throw new Error(parsed.error.issues[0]?.message ?? "Invalid order");
		}

		const input = parsed.data;
		market.get(input.symbol);
		const locked = balance.lock(input);

		const order: InternalOrder = {
			...input,
			filledQty: 0n,
			status: "OPEN",
			lockedAmount: locked.locked,
			spentAmount: 0n,
			createdAt: Date.now(),
		};

		orders.set(order.id, order);
		event.emit({ type: "order.created", order: toWireOrder(order, [], null) });

		const matchResult = match(order);

		for (const affected of matchResult.affectedOrders) {
			const affectedFills = matchResult.fills.filter(
				(fill) => fill.buyOrderId === affected.id || fill.sellOrderId === affected.id,
			);
			const eventType = affected.status === "FILLED" ? "order.filled" : "order.partially_filled";

			const affectedRecord = toWireOrder(
				affected,
				affectedFills,
				computeAveragePrice(affectedFills),
			);
			event.emit({ type: eventType, order: affectedRecord });

			if (affected.status === "FILLED")
				archive(affected, affectedFills, computeAveragePrice(affectedFills));
		}

		if (matchResult.fills.length > 0) {
			balance.settleFills(matchResult.fills);
			for (const fill of matchResult.fills) event.emit({ type: "fill.created", fill });
		}

		const averagePrice = computeAveragePrice(matchResult.fills);

		if (order.type === "MARKET" && matchResult.finalStatus === "PARTIALLY_FILLED") {
			order.status = "CANCELLED";
			balance.release(order);
			const record = archive(order, matchResult.fills, averagePrice);
			event.emit({ type: "order.cancelled", order: record });
			return record;
		}

		if (matchResult.finalStatus === "FILLED") {
			balance.release(order);
			const record = archive(order, matchResult.fills, averagePrice);
			event.emit({ type: "order.filled", order: record });
			return record;
		}

		if (matchResult.finalStatus === "PARTIALLY_FILLED") {
			event.emit({
				type: "order.partially_filled",
				order: toWireOrder(order, matchResult.fills, averagePrice),
			});
		}

		return toWireOrder(order, matchResult.fills, averagePrice);
	}

	function cancel(userId: string, id: string): OrderRecord {
		const order = orders.get(id);

		if (!order || order.userId !== userId) {
			const archivedOrder = archived.get(id);
			if (archivedOrder?.status === "FILLED") throw new Error("Filled orders cannot be cancelled");
			if (archivedOrder?.status === "CANCELLED") return archivedOrder;
			throw new Error("Order not found");
		}

		book.remove(order);
		order.status = "CANCELLED";
		balance.release(order);
		const record = archive(order, [], null);
		event.emit({ type: "order.cancelled", order: record });
		return record;
	}

	function get(id: string): OrderRecord | null {
		const live = orders.get(id);
		if (live) return toWireOrder(live, [], null);
		return archived.get(id) ?? null;
	}

	function listOpen(userId: string, symbol?: string): OrderRecord[] {
		return [...orders.values()]
			.filter(
				(order) =>
					order.userId === userId &&
					(order.status === "OPEN" || order.status === "PARTIALLY_FILLED") &&
					(symbol == null || order.symbol === symbol),
			)
			.sort((a, b) => b.createdAt - a.createdAt)
			.map((order) => toWireOrder(order, [], null));
	}

	function restore(records: readonly Omit<OrderRecord, "fills">[]) {
		for (const record of records) {
			if (
				record.type !== "LIMIT" ||
				record.price === null ||
				(record.status !== "OPEN" && record.status !== "PARTIALLY_FILLED") ||
				record.price <= 0n ||
				record.qty <= record.filledQty ||
				orders.has(record.id)
			) {
				continue;
			}

			const order: InternalOrder = {
				id: record.id,
				userId: record.userId,
				side: record.side,
				type: "LIMIT",
				symbol: record.symbol,
				price: record.price,
				qty: record.qty,
				filledQty: record.filledQty,
				status: record.status,
				lockedAmount: record.lockedAmount,
				spentAmount: record.spentAmount,
				createdAt: record.createdAt,
			};
			orders.set(order.id, order);
			book.add(order);
		}
	}

	return {
		place,
		cancel,
		get,
		listOpen,
		restore,
		reset() {
			orders.clear();
			archived.clear();
		},
	};
}

export type OrderModule = ReturnType<typeof createOrder>;
