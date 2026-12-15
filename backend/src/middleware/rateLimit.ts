import { rateLimit } from "express-rate-limit";
import { config } from "../config";
import { sendApiError } from "../utils/apiError";

function createLimiter(windowMs: number, limit: number) {
	return rateLimit({
		windowMs,
		limit,
		standardHeaders: true,
		legacyHeaders: false,

		skip: () => !config.rateLimit.enabled,

		handler: (_req, res) => {
			sendApiError(res, 429, "RATE_LIMITED", "Too many requests; try again later");
		},
	});
}

export const apiLimiter = createLimiter(config.rateLimit.api.windowMs, config.rateLimit.api.max);

export const authLimiter = createLimiter(config.rateLimit.auth.windowMs, config.rateLimit.auth.max);

export const orderLimiter = createLimiter(
	config.rateLimit.order.windowMs,
	config.rateLimit.order.max,
);
