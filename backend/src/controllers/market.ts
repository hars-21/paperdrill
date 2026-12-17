import type { Request, Response } from "express";
import { candleQuerySchema, symbolParamSchema, tradesQuerySchema } from "../schema/exchange";
import { prisma } from "../db";
import { getTicker, getTickers } from "../lib/ticker";
import { buildCandles } from "../lib/candle";
import { sendValidationError } from "../utils/validation";
import {
	formatTrades,
	formatDepth,
	formatCandles,
	formatTicker,
	formatTickers,
} from "../utils/formatter";
import { logger } from "../utils/logger";
import { marketStore } from "../store/market";
import { sendApiError } from "../utils/apiError";
import { engine } from "../lib/engine";

export async function getMarkets(_req: Request, res: Response) {
	try {
		const markets = await prisma.market.findMany();

		res.status(200).json({ data: markets });
	} catch (e) {
		logger.error("Failed to fetch markets", e);
		sendApiError(res, 500, "INTERNAL_ERROR", "Markets could not be loaded");
	}
}

export async function getTrades(req: Request, res: Response) {
	const parsedParams = symbolParamSchema.safeParse(req.params);
	const parsedQueries = tradesQuerySchema.safeParse(req.query);

	if (!parsedParams.success) {
		sendValidationError(res, parsedParams.error);
		return;
	}

	if (!parsedQueries.success) {
		sendValidationError(res, parsedQueries.error);
		return;
	}

	const { symbol } = parsedParams.data;
	const { limit = 50 } = parsedQueries.data;
	if (!marketStore.has(symbol)) {
		sendApiError(res, 404, "MARKET_NOT_FOUND", `Market ${symbol} was not found`);
		return;
	}

	const response = engine.trades.list(symbol, limit);

	res.status(200).json(formatTrades(response));
}

export async function getDepth(req: Request, res: Response) {
	const parsedParams = symbolParamSchema.safeParse(req.params);

	if (!parsedParams.success) {
		sendValidationError(res, parsedParams.error);
		return;
	}

	const { symbol } = parsedParams.data;
	if (!marketStore.has(symbol)) {
		sendApiError(res, 404, "MARKET_NOT_FOUND", `Market ${symbol} was not found`);
		return;
	}

	const response = engine.orderbook.getDepth(symbol);

	res.status(200).json(formatDepth(response, symbol));
}

// Candles
export async function getCandles(req: Request, res: Response) {
	const parsedParams = symbolParamSchema.safeParse(req.params);
	const parsedQueries = candleQuerySchema.safeParse(req.query);

	if (!parsedParams.success) {
		sendValidationError(res, parsedParams.error);
		return;
	}

	if (!parsedQueries.success) {
		sendValidationError(res, parsedQueries.error);
		return;
	}

	const { symbol } = parsedParams.data;
	const { interval = "15m" } = parsedQueries.data;
	if (!marketStore.has(symbol)) {
		sendApiError(res, 404, "MARKET_NOT_FOUND", `Market ${symbol} was not found`);
		return;
	}

	res.status(200).json({ data: formatCandles(buildCandles(symbol, interval)) });
}

export function getTickerHandler(req: Request, res: Response) {
	const parsedParams = symbolParamSchema.safeParse(req.params);

	if (!parsedParams.success) {
		sendValidationError(res, parsedParams.error);
		return;
	}

	const { symbol } = parsedParams.data;
	if (!marketStore.has(symbol)) {
		sendApiError(res, 404, "MARKET_NOT_FOUND", `Market ${symbol} was not found`);
		return;
	}

	res.status(200).json(formatTicker(getTicker(symbol)));
}

export function getTickersHandler(_req: Request, res: Response) {
	res.status(200).json(formatTickers(getTickers(marketStore.keys())));
}
