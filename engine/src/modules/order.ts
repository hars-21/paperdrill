import { orderPayloadSchema } from "../schema";
import type { BalancesModule } from "./balance";
import type { EventsModule } from "./event";
import type { MarketsModule } from "./market";
import type { OrderbookModule } from "./orderbook";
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

export function createOrders({
	markets,
	balances,
	orderbook,
	events,
	match,
}: {
	markets: MarketsModule;
	balances: BalancesModule;
	orderbook: OrderbookModule;
	events: EventsModule;
	match: (order: InternalOrder) => MatchResult;
}) {
	const orders = new Map<string, InternalOrder>();
	const archived = new Map<string, OrderStatus>();

	function finalize(id: string, status: OrderStatus) {
		orders.delete(id);
		archived.set(id, status);
	}

	function submit(payload: Record<string, unknown>) {
		const parsed = orderPayloadSchema.safeParse(payload);
		if (!parsed.success) {
			throw new Error(parsed.error.issues[0]?.message ?? "Invalid order");
		}

		const input = parsed.data;
		markets.get(input.symbol);
		const locked = balances.lock(input);

		const order: InternalOrder = {
			...input,
			filledQty: 0n,
			status: "OPEN",
			lockedAmount: locked.locked,
			spentAmount: 0n,
			createdAt: Date.now(),
		};

		orders.set(order.id, order);
		events.emit({ type: "order.created", order: toWireOrder(order, [], null) });

		const matchResult = match(order);

		for (const affected of matchResult.affectedOrders) {
			const affectedFills = matchResult.fills.filter(
				(fill) => fill.buyOrderId === affected.id || fill.sellOrderId === affected.id,
			);
			const eventType = affected.status === "FILLED" ? "order.filled" : "order.partially_filled";

			events.emit({
				type: eventType,
				order: toWireOrder(
					{ ...affected, lockedAmount: null },
					affectedFills,
					computeAveragePrice(affectedFills),
				),
			});

			if (affected.status === "FILLED") finalize(affected.id, "FILLED");
		}

		if (matchResult.fills.length > 0) {
			balances.settleFills(matchResult.fills);

			for (const fill of matchResult.fills) {
				events.emit({ type: "fill.created", fill });
			}
		}

		const averagePrice = computeAveragePrice(matchResult.fills);

		if (order.type === "MARKET" && matchResult.finalStatus === "PARTIALLY_FILLED") {
			order.status = "CANCELLED";
			events.emit({ type: "order.cancelled", order: toWireOrder(order, [], null) });
			finalize(order.id, "CANCELLED");
		} else if (matchResult.finalStatus === "FILLED") {
			events.emit({
				type: "order.filled",
				order: toWireOrder(order, matchResult.fills, averagePrice),
			});
			finalize(order.id, "FILLED");
		} else if (matchResult.finalStatus === "PARTIALLY_FILLED") {
			events.emit({ type: "order.partially_filled", order: toWireOrder(order, [], null) });
		}

		if (order.status === "FILLED" || order.status === "CANCELLED") {
			balances.release(order);
		}

		return {
			id: order.id,
			symbol: order.symbol,
			status: order.status,
			filledQty: order.filledQty,
			averagePrice,
			lockedAmount: order.lockedAmount,
			fills: matchResult.fills,
		};
	}

	function cancel(userId: string, id: string) {
		const order = orders.get(id);

		if (!order || order.userId !== userId) {
			const archivedStatus = archived.get(id);
			if (archivedStatus === "FILLED") throw new Error("Filled orders cannot be cancelled");
			if (archivedStatus === "CANCELLED") return { message: "Order already cancelled" };
			throw new Error("Order not found");
		}

		orderbook.remove(order);
		order.status = "CANCELLED";
		balances.release(order);
		orders.delete(id);
		archived.set(id, "CANCELLED");

		events.emit({
			type: "order.cancelled",
			order: toWireOrder(order, [], null),
		});

		return {
			id: order.id,
			symbol: order.symbol,
			status: order.status,
			qty: order.qty,
			filledQty: order.filledQty,
		};
	}

	return {
		submit,
		cancel,
		listOpen(userId: string): InternalOrder[] {
			return [...orders.values()]
				.filter(
					(order) =>
						order.userId === userId &&
						(order.status === "OPEN" || order.status === "PARTIALLY_FILLED"),
				)
				.sort((a, b) => b.createdAt - a.createdAt);
		},
		get(id: string) {
			return orders.get(id);
		},
		finalize,
		reset() {
			orders.clear();
			archived.clear();
		},
	};
}

export type OrdersModule = ReturnType<typeof createOrders>;
