import type { Request, Response } from "express";
import { prisma } from "../db";
import { tradeHistoryQuerySchema } from "../schema/exchange";
import { hasStarterClaim } from "../services/starterCredit";
import { sendApiError } from "../utils/apiError";
import { formatUserTrade } from "../utils/formatter";
import { logger } from "../utils/logger";
import { getUserId } from "../utils/principal";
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

function toProfile(user: ProfileUser, starterClaimed: boolean) {
	return {
		id: user.id,
		email: user.email,
		name: user.name,
		username: user.username,
		emailVerified: user.emailVerified,
		starterClaimed,
		needsOnboarding: !user.username || !starterClaimed,
	};
}

async function loadProfile(userId: string) {
	const [user, starterClaimed] = await Promise.all([
		prisma.user.findUnique({ where: { id: userId }, select: profileSelect }),
		hasStarterClaim(userId),
	]);

	if (!user) return null;
	return toProfile(user, starterClaimed);
}

export async function getUserData(req: Request, res: Response) {
	try {
		const profile = await loadProfile(getUserId(req));
		if (!profile) {
			sendApiError(res, 401, "AUTHENTICATION_REQUIRED", "Authentication required");
			return;
		}
		res.status(200).json(profile);
	} catch (error) {
		logger.error("Failed to load user profile", error);
		sendApiError(res, 500, "INTERNAL_ERROR", "User profile could not be loaded");
	}
}

export async function getTradeHistory(req: Request, res: Response) {
	const userId = getUserId(req);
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
