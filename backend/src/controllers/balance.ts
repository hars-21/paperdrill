import type { Request, Response } from "express";
import { prisma } from "../db";
import { balanceHistoryQuerySchema, balanceQuerySchema } from "../schema/exchange";
import { assetPrecision } from "../store/market";
import { fromBigInt } from "../utils/convert";
import { logger } from "../utils/logger";
import { sendValidationError } from "../utils/validation";
import { sendApiError, sendEngineError } from "../utils/apiError";
import { formatBalance, formatBalanceHistoryEntry } from "../utils/formatter";
import { sendToEngine } from "../utils/engineClient";
import { getUserId } from "../utils/principal";

function precisionFor(asset: string) {
	return assetPrecision.get(asset) ?? 0;
}

function amount(value: bigint, asset: string) {
	return fromBigInt(value, precisionFor(asset));
}

function netChange(available: bigint | null, locked: bigint | null) {
	return (available ?? 0n) + (locked ?? 0n);
}

export async function getBalance(req: Request, res: Response) {
	const userId = getUserId(req);
	const parsedQuery = balanceQuerySchema.safeParse(req.query);

	if (!parsedQuery.success) {
		sendValidationError(res, parsedQuery.error);
		return;
	}

	const { asset } = parsedQuery.data;
	const engineResponse = await sendToEngine("get_user_balance", { userId, asset });

	if (!engineResponse.success) {
		sendEngineError(res, engineResponse.error);
		return;
	}

	res
		.status(200)
		.json(formatBalance(engineResponse.data as Record<string, Record<string, unknown>>));
}

export async function getBalanceHistory(req: Request, res: Response) {
	const userId = getUserId(req);
	const parsedQuery = balanceHistoryQuerySchema.safeParse(req.query);

	if (!parsedQuery.success) {
		sendValidationError(res, parsedQuery.error);
		return;
	}

	const { asset, reason, page = 1, limit = 20 } = parsedQuery.data;
	const where = {
		userId,
		...(asset ? { asset } : {}),
		...(reason ? { reason } : {}),
	};

	try {
		const [entries, total, filteredTotals, historyAssets, balances] = await prisma.$transaction([
			prisma.balanceHistory.findMany({
				where,
				orderBy: { occurredAt: "desc" },
				skip: (page - 1) * limit,
				take: limit,
			}),
			prisma.balanceHistory.count({ where }),
			prisma.balanceHistory.aggregate({
				where,
				_sum: { deltaAvailable: true, deltaLocked: true },
			}),
			prisma.balanceHistory.groupBy({
				by: ["asset"],
				where: { userId },
				orderBy: { asset: "asc" },
				_count: { _all: true },
				_sum: { deltaAvailable: true, deltaLocked: true },
				_max: { occurredAt: true },
			}),
			prisma.balance.findMany({
				where: { userId },
				orderBy: { asset: "asc" },
			}),
		]);

		const currentByAsset = new Map(balances.map((balance) => [balance.asset, balance]));
		const historyByAsset = new Map(historyAssets.map((entry) => [entry.asset, entry]));
		const assets = [...new Set([...historyByAsset.keys(), ...currentByAsset.keys()])]
			.map((asset) => {
				const history = historyByAsset.get(asset);
				const current = currentByAsset.get(asset);
				const precision = precisionFor(asset);
				const available = current?.available ?? 0n;
				const locked = current?.locked ?? 0n;
				const entryCount =
					history && typeof history._count === "object" ? (history._count._all ?? 0) : 0;

				return {
					asset,
					available: fromBigInt(available, precision),
					locked: fromBigInt(locked, precision),
					total: fromBigInt(available + locked, precision),
					netChange: fromBigInt(
						netChange(history?._sum?.deltaAvailable ?? null, history?._sum?.deltaLocked ?? null),
						precision,
					),
					entryCount,
					lastChangedAt: history?._max?.occurredAt?.toISOString() ?? null,
				};
			})
			.sort((left, right) => {
				const leftFunded = Number(left.total) !== 0 ? 0 : 1;
				const rightFunded = Number(right.total) !== 0 ? 0 : 1;
				if (leftFunded !== rightFunded) return leftFunded - rightFunded;
				return left.asset.localeCompare(right.asset);
			});

		const totalPages = Math.max(1, Math.ceil(total / limit));

		res.status(200).json({
			entries: entries.map(formatBalanceHistoryEntry),
			pagination: {
				page,
				limit,
				total,
				totalPages,
				hasNextPage: page < totalPages,
				hasPreviousPage: page > 1,
			},
			assets,
			filtered: {
				entryCount: total,
				netChange: asset
					? amount(
							netChange(filteredTotals._sum.deltaAvailable, filteredTotals._sum.deltaLocked),
							asset,
						)
					: null,
			},
		});
	} catch (error) {
		logger.error("Failed to fetch balance history", error);
		sendApiError(res, 500, "INTERNAL_ERROR", "Balance history could not be loaded");
	}
}
