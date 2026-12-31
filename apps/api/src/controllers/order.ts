import type { Request, Response } from "express";
import { orderBodySchema, orderIdParamSchema, orderQuerySchema } from "../schema/exchange";
import { sendValidationError } from "../utils/validation";
import { marketStore } from "../store/market";
import { toBigInt } from "../utils/convert";
import { formatOrder, formatOrders, formatCancel } from "../utils/formatter";
import { prisma } from "../db";
import { logger } from "../utils/logger";
import { sendApiError, sendEngineError } from "../utils/apiError";
import { engine } from "../lib/engine";

export async function createOrder(req: Request, res: Response) {
	const userId = req.user!.id;
	const parsedBody = orderBodySchema.safeParse(req.body);

	if (!parsedBody.success) {
		sendValidationError(res, parsedBody.error);
		return;
	}

	const { side, type, symbol, qty } = parsedBody.data;

	const market = marketStore.get(symbol);

	if (!market) {
		sendApiError(res, 404, "MARKET_NOT_FOUND", `Market ${symbol} was not found`);
		return;
	}

	let scaledQty: bigint;
	let scaledPrice: bigint | null;
	try {
		scaledQty = toBigInt(qty, market.qtyPrecision);
		scaledPrice = type === "MARKET" ? null : toBigInt(parsedBody.data.price, market.pricePrecision);
	} catch (error) {
		sendApiError(res, 400, "VALIDATION_ERROR", "Order precision is invalid for this market", [
			{ message: error instanceof Error ? error.message : "Invalid order precision" },
		]);
		return;
	}
	const id = crypto.randomUUID();

	let response;
	try {
		response = engine.order.place({
			id,
			userId,
			type,
			side,
			symbol,
			price: scaledPrice?.toString() ?? null,
			qty: scaledQty.toString(),
		});
	} catch (error) {
		sendEngineError(res, error instanceof Error ? error.message : undefined);
		return;
	}

	res.status(201).json(formatOrder(response));
}

export async function getOpenOrders(req: Request, res: Response) {
	const userId = req.user!.id;

	const response = engine.order.listOpen(userId);

	res.status(200).json(formatOrders(response));
}

export async function getOrders(req: Request, res: Response) {
	const userId = req.user!.id;
	const parsedQueries = orderQuerySchema.safeParse(req.query);

	if (!parsedQueries.success) {
		sendValidationError(res, parsedQueries.error);
		return;
	}

	try {
		const { symbol, status, limit = 10, page = 1 } = parsedQueries.data;

		const orders = await prisma.order.findMany({
			where: {
				userId: userId,
				symbol: symbol,
				status: status,
			},
			take: limit,
			skip: (page - 1) * limit,
			orderBy: { createdAt: "desc" },
		});

		res.status(200).json(formatOrders(orders));
	} catch (err) {
		logger.error("Failed to fetch order", err);
		sendApiError(res, 500, "INTERNAL_ERROR", "Order history could not be loaded");
	}
}

export async function getOrderById(req: Request, res: Response) {
	const userId = req.user!.id;
	const parsedParams = orderIdParamSchema.safeParse(req.params);

	if (!parsedParams.success) {
		sendValidationError(res, parsedParams.error);
		return;
	}

	try {
		const { orderId } = parsedParams.data;

		const order = await prisma.order.findUnique({
			where: {
				id: orderId,
				userId: userId,
			},
		});

		if (!order) {
			sendApiError(res, 404, "ORDER_NOT_FOUND", "Order not found");
			return;
		}

		res.status(200).json(formatOrder(order as Record<string, unknown>));
	} catch (err) {
		logger.error("Failed to fetch order", err);
		sendApiError(res, 500, "INTERNAL_ERROR", "Order could not be loaded");
	}
}

export async function cancelOrder(req: Request, res: Response) {
	const userId = req.user!.id;
	const parsedParams = orderIdParamSchema.safeParse(req.params);

	if (!parsedParams.success) {
		sendValidationError(res, parsedParams.error);
		return;
	}

	const { orderId } = parsedParams.data;
	let response;
	try {
		response = engine.order.cancel(userId, orderId);
	} catch (error) {
		sendEngineError(res, error instanceof Error ? error.message : undefined);
		return;
	}

	res.status(200).json(formatCancel(response));
}
