import { Pool } from "pg";
import { config } from "./config";
import type { MakerOrder } from "./types";

export const pool = new Pool({
	connectionString: config.databaseUrl,
	...(config.env === "production" && { ssl: { rejectUnauthorized: true } }),
});

export interface MarketRow {
	symbol: string;
	baseAsset: string;
	quoteAsset: string;
	pricePrecision: number;
	qtyPrecision: number;
}

export interface ResolvedMarket extends MarketRow {
	userId: string;
}

export async function connectDB() {
	await pool.query("SELECT 1");
}

export async function disconnectDB() {
	await pool.end();
}

export async function resolveMarkets(): Promise<ResolvedMarket[]> {
	const symbols = config.markets.map((binding) => binding.symbol);
	const emails = config.markets.map((binding) => binding.serviceEmail);

	const [marketsResult, usersResult] = await Promise.all([
		pool.query<MarketRow>(
			`SELECT symbol, "baseAsset", "quoteAsset", "pricePrecision", "qtyPrecision"
			 FROM "Market" WHERE symbol = ANY($1::text[])`,
			[symbols],
		),
		pool.query<{ id: string; email: string }>(
			`SELECT id, email FROM "User" WHERE type = $1 AND email = ANY($2::text[])`,
			["SERVICE", emails],
		),
	]);

	const markets = new Map(marketsResult.rows.map((row) => [row.symbol, row]));
	const users = new Map(usersResult.rows.map((row) => [row.email, row.id]));

	return config.markets.map((binding) => {
		const market = markets.get(binding.symbol);
		const userId = users.get(binding.serviceEmail);

		if (!market) throw new Error(`Unknown allowlisted market: ${binding.symbol}`);
		if (!userId) throw new Error(`Unknown SERVICE account: ${binding.serviceEmail}`);

		return { ...market, userId };
	});
}

export interface SnapshotBalance {
	userId: string;
	asset: string;
	available: bigint;
	locked: bigint;
}

export interface MakerSnapshot {
	balances: SnapshotBalance[];
	orders: MakerOrder[];
}

interface BalanceRow {
	userId: string;
	asset: string;
	available: string;
	locked: string;
}

interface OrderRow {
	id: string;
	userId: string;
	symbol: string;
	price: string | null;
	qty: string;
	type: MakerOrder["type"];
	side: MakerOrder["side"];
	filledQty: string;
	status: MakerOrder["status"];
	createdAt: Date | string | number;
}

function asBigInt(value: unknown, field: string): bigint {
	if (typeof value === "bigint") return value;
	if (typeof value === "string" || typeof value === "number") {
		try {
			return BigInt(value);
		} catch {
			// fall through
		}
	}
	throw new Error(`${field} must be a scaled integer`);
}

function asTimestamp(value: unknown, field: string): number {
	const timestamp =
		value instanceof Date
			? value.getTime()
			: typeof value === "number"
				? value
				: new Date(String(value)).getTime();

	if (!Number.isFinite(timestamp)) throw new Error(`${field} must be a timestamp`);
	return timestamp;
}

export async function loadMakerSnapshot(markets: ResolvedMarket[]): Promise<MakerSnapshot> {
	const userIds = [...new Set(markets.map((market) => market.userId))];
	const symbols = [...new Set(markets.map((market) => market.symbol))];
	const assets = [...new Set(markets.flatMap((market) => [market.baseAsset, market.quoteAsset]))];

	const [balancesResult, ordersResult] = await Promise.all([
		pool.query<BalanceRow>(
			`SELECT "userId", asset, available, locked
			 FROM "Balance"
			 WHERE "userId" = ANY($1::text[]) AND asset = ANY($2::text[])`,
			[userIds, assets],
		),
		pool.query<OrderRow>(
			`SELECT id, "userId", symbol, price, qty, type, side, "filledQty", status, "createdAt"
			 FROM "Order"
			 WHERE "userId" = ANY($1::text[])
			   AND symbol = ANY($2::text[])
			   AND status IN ('OPEN', 'PARTIALLY_FILLED')`,
			[userIds, symbols],
		),
	]);

	return {
		balances: balancesResult.rows.map((row) => ({
			userId: row.userId,
			asset: row.asset,
			available: asBigInt(row.available, "balance.available"),
			locked: asBigInt(row.locked, "balance.locked"),
		})),
		orders: ordersResult.rows.map((row) => ({
			id: row.id,
			userId: row.userId,
			symbol: row.symbol,
			side: row.side,
			type: row.type,
			price: row.price === null ? null : asBigInt(row.price, "order.price"),
			qty: asBigInt(row.qty, "order.qty"),
			filledQty: asBigInt(row.filledQty, "order.filledQty"),
			status: row.status,
			createdAt: asTimestamp(row.createdAt, "order.createdAt"),
		})),
	};
}
