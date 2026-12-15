import "dotenv/config";
import type { CookieOptions } from "express";
import z from "zod";

const envSchema = z.object({
	NODE_ENV: z.enum(["development", "production", "test"]),
	PORT: z.coerce.number().default(8000),
	CORS_ORIGIN: z.string(),

	DATABASE_URL: z.string(),

	BETTER_AUTH_SECRET: z.string().min(1),
	BETTER_AUTH_URL: z.string().optional(),
	GOOGLE_CLIENT_ID: z.string().optional(),
	GOOGLE_CLIENT_SECRET: z.string().optional(),

	RESEND_API_KEY: z.string().trim().min(1).optional(),
	EMAIL_FROM: z.string().trim().min(1).optional(),

	RATE_LIMIT_ENABLED: z
		.string()
		.transform((v) => v !== "false")
		.default(true),
	RATE_LIMIT_API_MAX: z.coerce.number().default(600),
	RATE_LIMIT_API_WINDOW_MS: z.coerce.number().default(60000),
	RATE_LIMIT_AUTH_MAX: z.coerce.number().default(10),
	RATE_LIMIT_AUTH_WINDOW_MS: z.coerce.number().default(15 * 60000),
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

	resend: {
		apiKey: env.RESEND_API_KEY,
		from: env.EMAIL_FROM,
	},

	db: {
		url: env.DATABASE_URL,
	},

	rateLimit: {
		enabled: env.RATE_LIMIT_ENABLED,
		api: {
			max: env.RATE_LIMIT_API_MAX,
			windowMs: env.RATE_LIMIT_API_WINDOW_MS,
		},
		auth: {
			max: env.RATE_LIMIT_AUTH_MAX,
			windowMs: env.RATE_LIMIT_AUTH_WINDOW_MS,
		},
		order: {
			max: env.RATE_LIMIT_ORDER_MAX,
			windowMs: env.RATE_LIMIT_ORDER_WINDOW_MS,
		},
	},

	auth: {
		betterAuthSecret: env.BETTER_AUTH_SECRET,
		betterAuthUrl: env.BETTER_AUTH_URL ?? `http://localhost:${env.PORT}`,
		googleClientId: env.GOOGLE_CLIENT_ID,
		googleClientSecret: env.GOOGLE_CLIENT_SECRET,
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
