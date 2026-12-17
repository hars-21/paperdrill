import type { Request, Response } from "express";
import { prisma } from "../db";
import { tradeHistoryQuerySchema } from "../schema/exchange";
import { sendApiError } from "../utils/apiError";
import { formatUserTrade } from "../utils/formatter";
import { logger } from "../utils/logger";
import { sendValidationError } from "../utils/validation";

type ProfileUser = {
	id: string;
	email: string;
	name: string;
	username: string | null;
	emailVerified: boolean;
};

const profileSelect = {
	id: true,
	email: true,
	name: true,
	username: true,
	emailVerified: true,
} as const;

export async function getUserData(req: Request, res: Response) {
	try {
		const user = await prisma.user.findUnique({
			where: { id: req.user!.id },
			select: profileSelect,
		});
		if (!user) {
			sendApiError(res, 401, "AUTHENTICATION_REQUIRED", "Authentication required");
			return;
		}
		res.status(200).json(user);
	} catch (error) {
		logger.error("Failed to load user profile", error);
		sendApiError(res, 500, "INTERNAL_ERROR", "User profile could not be loaded");
	}
}

export async function getTradeHistory(req: Request, res: Response) {
	const userId = req.user!.id;
	const parsed = tradeHistoryQuerySchema.safeParse(req.query);
	if (!parsed.success) {
		sendValidationError(res, parsed.error);
		return;
	}

	try {
		const { limit = 100 } = parsed.data;
		const fills = await prisma.fill.findMany({
			where: { OR: [{ buyerId: userId }, { sellerId: userId }] },
			orderBy: { createdAt: "desc" },
			take: limit,
		});

		res
			.status(200)
			.json(
				fills.map((fill) => formatUserTrade(fill as unknown as Record<string, unknown>, userId)),
			);
	} catch (error) {
		logger.error("Failed to fetch trade history", error);
		sendApiError(res, 500, "INTERNAL_ERROR", "Trade history could not be loaded");
	}
}
