import type { CancelResult, DepthSnapshot, Fill, OrderResult, UserData } from "@/types/api";
import { config } from "./env";
import type {
	Candle,
	Market,
	OrderRecord,
	Ticker,
	UserBalance,
	UserTrade,
} from "@/types";

const BASE = `${config.apiBaseUrl}/v1`;

export class ApiError extends Error {
	constructor(
		message: string,
		public status: number,
		public code?: string,
		public details?: Array<{ field?: string; message: string }>,
		public requestId?: string,
	) {
		super(message);
		this.name = "ApiError";
	}
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
	try {
		const res = await fetch(`${BASE}${path}`, {
			credentials: "include",
			headers: {
				"Content-Type": "application/json",
				...options.headers,
			},
			...options,
		});

		let data: Record<string, unknown>;

		try {
			data = await res.json();
		} catch {
			throw new ApiError(`Server returned ${res.status}: ${res.statusText}`, res.status);
		}

		if (!res.ok) {
			const payloadError = data?.error;
			if (payloadError && typeof payloadError === "object") {
				const structured = payloadError as {
					code?: string;
					message?: string;
					details?: Array<{ field?: string; message: string }>;
				};
				throw new ApiError(
					structured.message ?? `Request failed: ${res.status}`,
					res.status,
					structured.code,
					structured.details,
					typeof data.requestId === "string" ? data.requestId : undefined,
				);
			}

			const message =
				typeof payloadError === "string"
					? payloadError
					: typeof data?.message === "string"
						? data.message
						: `Request failed: ${res.status}`;
			throw new ApiError(message, res.status);
		}

		return data as T;
	} catch (err) {
		if (err instanceof TypeError && err.message === "Failed to fetch") {
			throw new Error("Network error: unable to reach the server");
		}

		throw err;
	}
}

export const api = {
	getMe() {
		return request<UserData>("/users/me");
	},

	getMarkets() {
		return request<{ data: Market[] }>("/markets");
	},

	getTicker(symbol: string) {
		return request<Ticker>(`/markets/${symbol}/ticker`);
	},

	getAllTickers() {
		return request<Ticker[]>("/markets/tickers");
	},

	getDepth(symbol: string) {
		return request<DepthSnapshot>(`/markets/${symbol}/orderbook`);
	},

	getTrades(symbol: string, limit?: number) {
		const params = limit ? `?limit=${limit}` : "";
		return request<Fill[]>(`/markets/${symbol}/trades${params}`);
	},

	getCandles(symbol: string, interval: string) {
		return request<{ data: Omit<Candle, "symbol" | "event">[] }>(
			`/markets/${symbol}/candles?interval=${interval}`,
		);
	},

	getBalance(asset?: string) {
		const params = asset ? `?asset=${encodeURIComponent(asset)}` : "";
		return request<UserBalance>(`/balances${params}`);
	},

	getOpenOrders() {
		return request<OrderRecord[]>("/orders/open");
	},

	getOrders(params?: { symbol?: string; status?: string; limit?: number; page?: number }) {
		const q = new URLSearchParams();
		if (params?.symbol) q.set("symbol", params.symbol);
		if (params?.status) q.set("status", params.status);
		if (params?.limit) q.set("limit", String(params.limit));
		if (params?.page) q.set("page", String(params.page));
		const qs = q.toString();
		return request<OrderRecord[]>(`/orders${qs ? `?${qs}` : ""}`);
	},

	getTradeHistory(limit = 100) {
		return request<UserTrade[]>(`/trades?limit=${limit}`);
	},

	createOrder(
		side: "BUY" | "SELL",
		type: "LIMIT" | "MARKET",
		symbol: string,
		qty: string,
		price?: string | null,
	) {
		return request<OrderResult>("/orders", {
			method: "POST",
			body: JSON.stringify({ side, type, symbol, qty, price: price ?? null }),
		});
	},

	cancelOrder(orderId: string) {
		return request<CancelResult>(`/orders/${orderId}`, { method: "DELETE" });
	},
};
