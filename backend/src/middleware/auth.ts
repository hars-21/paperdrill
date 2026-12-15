import type { Request, Response, NextFunction } from "express";
import { fromNodeHeaders } from "better-auth/node";
import { auth } from "../lib/auth";
import { sendApiError } from "../utils/apiError";

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
	try {
		const session = await auth.api.getSession({
			headers: fromNodeHeaders(req.headers),
		});

		if (!session?.user) {
			sendApiError(res, 401, "AUTHENTICATION_REQUIRED", "Authentication required");
			return;
		}

		req.user = {
			id: session.user.id,
			email: session.user.email,
			emailVerified: session.user.emailVerified,
		};

		next();
	} catch (error) {
		next(error);
	}
}
