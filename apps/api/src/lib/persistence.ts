import type { EngineEvent, OrderRecord } from "../../../../engine/src";
import { prisma } from "../db";
import { engine } from "./engine";
import { logger } from "../utils/logger";

let queue = Promise.resolve();
let enabled = true;

export function setPersistenceEnabled(value: boolean) {
	enabled = value;
}

function orderData(order: OrderRecord) {
	return {
		id: order.id,
		userId: order.userId,
		symbol: order.symbol,
		price: order.price,
		qty: order.qty,
		type: order.type,
		side: order.side,
		filledQty: order.filledQty,
		status: order.status,
		lockedAmount: order.lockedAmount,
		spentAmount: order.spentAmount,
		averagePrice: order.averagePrice,
		createdAt: new Date(order.createdAt),
	};
}

async function apply(event: EngineEvent) {
	switch (event.type) {
		case "order.created":
		case "order.partially_filled":
		case "order.filled":
		case "order.cancelled": {
			const data = orderData(event.order);
			await prisma.order.upsert({ where: { id: data.id }, create: data, update: data });
			break;
		}
		case "fill.created": {
			const fill = event.fill;
			const data = {
				id: fill.id,
				symbol: fill.symbol,
				price: fill.price,
				qty: fill.qty,
				isBuyerMaker: fill.isBuyerMaker,
				buyOrderId: fill.buyOrderId,
				sellOrderId: fill.sellOrderId,
				buyerId: fill.buyerId,
				sellerId: fill.sellerId,
				createdAt: new Date(fill.createdAt),
			};
			await prisma.fill.upsert({ where: { id: data.id }, create: data, update: {} });
			break;
		}
		case "balance.changed": {
			const data = {
				userId: event.userId,
				asset: event.asset,
				available: event.available,
				locked: event.locked,
				updatedAt: new Date(event.occurredAt),
			};
			await prisma.balance.upsert({
				where: { userId_asset: { userId: data.userId, asset: data.asset } },
				create: data,
				update: data,
			});
			break;
		}
		case "depth.changed":
			break;
	}
}

export function subscribePersistence() {
	return engine.event.onAny((event) => {
		if (!enabled || event.type === "depth.changed") return;
		queue = queue
			.then(() => apply(event))
			.catch((error) =>
				logger.error("Failed to persist engine event", { type: event.type, error }),
			);
	});
}

export function waitForPersistence() {
	return queue;
}
