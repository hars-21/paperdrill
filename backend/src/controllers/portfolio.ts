import type { Request, Response } from "express";
import { prisma } from "../db";
import { portfolioHistoryQuerySchema } from "../schema/portfolio";
import { loadPortfolioView, quoteContext } from "../services/portfolio";
import { marketStore } from "../store/market";
import { sendApiError } from "../utils/apiError";
import { fromBigInt } from "../utils/convert";
import { logger } from "../utils/logger";
import { formatPortfolioView } from "../utils/portfolioFormat";
import { sendValidationError } from "../utils/validation";
import { getUserId } from "../utils/principal";

const RANGE_MS = {
	"24h": 24 * 60 * 60 * 1000,
	"7d": 7 * 24 * 60 * 60 * 1000,
	"30d": 30 * 24 * 60 * 60 * 1000,
	"90d": 90 * 24 * 60 * 60 * 1000,
	all: null,
} as const;

const MAX_CHART_POINTS = 120;

interface HistoryPoint {
	at: number;
	cash: bigint;
	positionsValue: bigint;
	equity: bigint;
	realizedPnl: bigint;
	unrealizedPnl: bigint;
	netContributions: bigint;
	partial: boolean;
}

function quote() {
	return quoteContext([...marketStore.values()]);
}

function downsample<T extends { at: number }>(points: T[]) {
	if (points.length <= MAX_CHART_POINTS) return points;

	const first = points[0];
	const last = points[points.length - 1];
	if (!first || !last) return points;

	const span = Math.max(1, last.at - first.at);
	const bucketMs = Math.max(1, Math.ceil(span / (MAX_CHART_POINTS - 2)));
	const buckets = new Map<number, T>();
	for (const point of points) buckets.set(Math.floor(point.at / bucketMs), point);

	const sampled = [...buckets.values()].sort((left, right) => left.at - right.at);
	if (sampled[0] !== first) sampled.unshift(first);
	if (sampled[sampled.length - 1] !== last) sampled.push(last);

	return sampled;
}

export async function getPortfolio(req: Request, res: Response) {
	const userId = getUserId(req);

	try {
		const view = await loadPortfolioView(userId);

		if (!view) {
			sendApiError(
				res,
				503,
				"PORTFOLIO_UNAVAILABLE",
				"Portfolio valuation is temporarily unavailable",
			);
			return;
		}

		res.status(200).json(formatPortfolioView(view));
	} catch (error) {
		logger.error("Failed to load portfolio", error);
		sendApiError(
			res,
			503,
			"PORTFOLIO_UNAVAILABLE",
			"Portfolio valuation is temporarily unavailable",
		);
	}
}

export async function getPortfolioHistory(req: Request, res: Response) {
	const userId = getUserId(req);
	const parsedQuery = portfolioHistoryQuerySchema.safeParse(req.query);

	if (!parsedQuery.success) {
		sendValidationError(res, parsedQuery.error);
		return;
	}

	const { range = "30d", limit = 2000 } = parsedQuery.data;
	const span = RANGE_MS[range];
	const from = span == null ? null : new Date(Date.now() - span);
	const { quoteAsset, quotePrecision } = quote();

	try {
		const rows = await prisma.portfolioSnapshot.findMany({
			where: {
				userId,
				...(from ? { at: { gte: from } } : {}),
			},
			orderBy: { at: "desc" },
			take: limit,
			select: {
				at: true,
				cash: true,
				positionsValue: true,
				equity: true,
				realizedPnl: true,
				unrealizedPnl: true,
				netContributions: true,
				partial: true,
			},
		});

		const ordered: HistoryPoint[] = rows.reverse().map((row) => ({
			at: row.at.getTime(),
			cash: row.cash,
			positionsValue: row.positionsValue,
			equity: row.equity,
			realizedPnl: row.realizedPnl,
			unrealizedPnl: row.unrealizedPnl,
			netContributions: row.netContributions,
			partial: row.partial,
		}));
		const points = downsample(ordered);

		res.status(200).json({
			quoteAsset,
			range,
			from: new Date(ordered[0]?.at ?? from?.getTime() ?? Date.now()).toISOString(),
			to: new Date().toISOString(),
			points: points.map((point) => ({
				at: new Date(point.at).toISOString(),
				cash: fromBigInt(point.cash, quotePrecision),
				positionsValue: fromBigInt(point.positionsValue, quotePrecision),
				equity: fromBigInt(point.equity, quotePrecision),
				realizedPnl: fromBigInt(point.realizedPnl, quotePrecision),
				unrealizedPnl: fromBigInt(point.unrealizedPnl, quotePrecision),
				netContributions: fromBigInt(point.netContributions, quotePrecision),
				totalPnl: fromBigInt(point.equity - point.netContributions, quotePrecision),
				partial: point.partial,
			})),
		});
	} catch (error) {
		logger.error("Failed to load portfolio history", error);
		sendApiError(res, 500, "INTERNAL_ERROR", "Portfolio history could not be loaded");
	}
}
