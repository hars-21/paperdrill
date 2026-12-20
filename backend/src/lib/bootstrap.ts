import { prisma } from "../db";
import { engine } from "./engine";
import { setPersistenceEnabled, subscribePersistence, waitForPersistence } from "./persistence";
import { loadMarkets, marketStore } from "../store/market";
import { toBigInt } from "../utils/convert";
import { logger } from "../utils/logger";

export const LIQUIDITY_USER_ID = "paperdrill-liquidity";

const REFERENCE_PRICES: Record<string, string> = {
	BTC_USD: "65000.00",
	ETH_USD: "3500.00",
	SOL_USD: "150.00",
};

async function cancelStaleOrders() {
	const stale = await prisma.order.findMany({
		where: { status: { in: ["OPEN", "PARTIALLY_FILLED"] } },
	});
	if (stale.length === 0) return;

	await prisma.order.updateMany({
		where: { id: { in: stale.map((order) => order.id) } },
		data: { status: "CANCELLED" },
	});

	const refunds = new Map<string, bigint>();
	for (const order of stale) {
		const market = marketStore.get(order.symbol);
		if (!market) continue;

		const asset = order.side === "BUY" ? market.quoteAsset : market.baseAsset;
		const amount =
			order.side === "BUY"
				? (order.lockedAmount ?? 0n) - order.spentAmount
				: order.qty - order.filledQty;
		if (amount <= 0n) continue;

		const key = `${order.userId}:${asset}`;
		refunds.set(key, (refunds.get(key) ?? 0n) + amount);
	}

	for (const [key, amount] of refunds) {
		const [userId, asset] = key.split(":");
		await prisma.balance.update({
			where: { userId_asset: { userId: userId!, asset: asset! } },
			data: { available: { increment: amount }, locked: { decrement: amount } },
		});
	}

	logger.info(`Cancelled ${stale.length} stale open orders`);
}

async function restoreState() {
	setPersistenceEnabled(false);
	try {
		const balances = await prisma.balance.findMany();
		for (const row of balances) {
			engine.balance.deposit(row.userId, row.asset, row.available);
		}

		const fills = await prisma.fill.findMany({ orderBy: { createdAt: "asc" } });
		engine.trade.restore(fills.map((fill) => ({ ...fill, createdAt: fill.createdAt.getTime() })));
	} finally {
		setPersistenceEnabled(true);
	}
}

async function ensureLiquidityBalance(asset: string, amount: bigint) {
	const existing = await prisma.balance.findUnique({
		where: { userId_asset: { userId: LIQUIDITY_USER_ID, asset } },
	});
	if (!existing) engine.balance.deposit(LIQUIDITY_USER_ID, asset, amount);
}

async function seedLiquidity() {
	await prisma.user.createMany({ data: [{ id: LIQUIDITY_USER_ID }], skipDuplicates: true });

	for (const market of marketStore.values()) {
		const reference = REFERENCE_PRICES[market.symbol];
		if (!reference) continue;

		await ensureLiquidityBalance(
			market.quoteAsset,
			toBigInt("100000000.00", market.pricePrecision),
		);
		await ensureLiquidityBalance(
			market.baseAsset,
			toBigInt("100000.00", market.qtyPrecision),
		);

		const mid = toBigInt(reference, market.pricePrecision);
		const step = mid / 200n;
		const qty = toBigInt("1", market.qtyPrecision);

		for (let i = 1; i <= 5; i++) {
			const offset = step * BigInt(i);
			for (const [side, price] of [
				["BUY", mid - offset],
				["SELL", mid + offset],
			] as const) {
				engine.order.place({
					id: `liquidity:${market.symbol}:${side}:${i}`,
					userId: LIQUIDITY_USER_ID,
					side,
					type: "LIMIT",
					symbol: market.symbol,
					price: price.toString(),
					qty: qty.toString(),
				});
			}
		}
	}

	logger.info("Starter liquidity orders placed");
}

export async function bootstrap() {
	await loadMarkets();
	engine.market.configure([...marketStore.values()]);
	subscribePersistence();
	await cancelStaleOrders();
	await restoreState();
	await seedLiquidity();
	await waitForPersistence();
}
