import type { NextFunction, Request, Response } from "express";
import { config } from "../config";
import { prisma } from "../db";
import { engine } from "../lib/engine";
import { createGuestCookie, guestCookieOptions, readGuestCookie } from "../lib/guest";
import { STARTER_BALANCE_ASSET, starterBalanceAmount } from "../services/account-bootstrap";
import { logger } from "../utils/logger";

export async function guestUser(req: Request, res: Response, next: NextFunction) {
	try {
		const existingId = readGuestCookie(req.headers.cookie, config.guest.secret);
		const userId = existingId ?? crypto.randomUUID();

		const created = await prisma.user.createMany({
			data: [{ id: userId }],
			skipDuplicates: true,
		});

		if (created.count > 0) {
			engine.balance.initialize(userId, STARTER_BALANCE_ASSET, starterBalanceAmount());
			if (!existingId) {
				res.cookie(config.guest.cookieName, createGuestCookie(userId), guestCookieOptions());
			}
		}

		req.user = { id: userId };
		next();
	} catch (error) {
		logger.error("Failed to resolve guest user", error);
		next(error);
	}
}
