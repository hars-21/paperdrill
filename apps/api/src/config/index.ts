import "dotenv/config";
import type { CookieOptions } from "express";
import z from "zod";

const envSchema = z.object({
	NODE_ENV: z.enum(["development", "production", "test"]),
	PORT: z.coerce.number().default(8000),
	CORS_ORIGIN: z.string(),

	DATABASE_URL: z.string(),
	GUEST_SECRET: z.string().min(16),

	RATE_LIMIT_ENABLED: z
		.string()
		.transform((v) => v !== "false")
		.default(true),
	RATE_LIMIT_API_MAX: z.coerce.number().default(600),
	RATE_LIMIT_API_WINDOW_MS: z.coerce.number().default(60000),
	RATE_LIMIT_ORDER_MAX: z.coerce.number().default(30),
	RATE_LIMIT_ORDER_WINDOW_MS: z.coerce.number().default(60000),

	LOG_LEVEL: z.enum(["debug", "info"]),

	SENTRY_DSN: z.string().trim().optional(),
	SENTRY_ENVIRONMENT: z.string().trim().optional(),
});

const env = envSchema.parse(process.env);

const isProduction = env.NODE_ENV === "production";

export const config = {
	app: {
		env: env.NODE_ENV,
		port: env.PORT,
		logLevel: env.LOG_LEVEL,
		url: env.CORS_ORIGIN.split(",")[0],
	},

	db: {
		url: env.DATABASE_URL,
	},

	guest: {
		secret: env.GUEST_SECRET,
		cookieName: "pd_guest",
		maxAgeMs: 365 * 24 * 60 * 60 * 1000,
	},

	rateLimit: {
		enabled: env.RATE_LIMIT_ENABLED,
		api: {
			max: env.RATE_LIMIT_API_MAX,
			windowMs: env.RATE_LIMIT_API_WINDOW_MS,
		},
		order: {
			max: env.RATE_LIMIT_ORDER_MAX,
			windowMs: env.RATE_LIMIT_ORDER_WINDOW_MS,
		},
	},

	cors: {
		origin: env.NODE_ENV === "production" ? env.CORS_ORIGIN.split(",") : ["http://localhost:3000"],
		methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
		optionsSuccessStatus: 200,
		credentials: true,
	},

	cookie: {
		httpOnly: true,
		secure: isProduction,
		sameSite: isProduction ? "none" : "lax",
		path: "/",
	} satisfies CookieOptions,

	sentry: {
		enabled: Boolean(env.SENTRY_DSN) && env.NODE_ENV !== "test",
		dsn: env.SENTRY_DSN,
		environment: env.SENTRY_ENVIRONMENT ?? env.NODE_ENV,
	},
};
