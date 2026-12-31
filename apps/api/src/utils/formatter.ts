import { marketStore, assetPrecision } from "../store/market";
import { fromBigInt } from "./convert";

type LooseRecord = Record<string, unknown>;

function asRecord(value: object): LooseRecord {
	return value as LooseRecord;
}

function fmt(val: unknown, prec: number): string | number | null {
	if (val == null) return null;
	if (typeof val === "number") return val;
	return fromBigInt(typeof val === "bigint" ? val : BigInt(val as string), prec);
}

function getMarket(symbol: string) {
	const m = marketStore.get(symbol);
	if (!m) throw new Error(`Unknown market: ${symbol}`);
	return m;
}

export function formatOrder(order: object) {
	const data = asRecord(order);
	const m = getMarket(data.symbol as string);
	const createdAt = data.createdAt;

	const formatted = {
		id: data.id,
		userId: data.userId,
		symbol: data.symbol,
		side: data.side,
		type: data.type,
		status: data.status,
		price: fmt(data.price, m.pricePrecision),
		qty: fmt(data.qty, m.qtyPrecision),
		filledQty: fmt(data.filledQty, m.qtyPrecision),
		averagePrice: fmt(data.averagePrice, m.pricePrecision),
		createdAt:
			typeof createdAt === "number"
				? new Date(createdAt).toISOString()
				: createdAt instanceof Date
					? createdAt.toISOString()
					: createdAt,
	};

	return Object.fromEntries(Object.entries(formatted).filter(([, value]) => value != null));
}

export function formatOrders(orders: readonly object[]) {
	return orders.map(formatOrder);
}

export function formatTrade(trade: object) {
	const data = asRecord(trade);
	const m = getMarket(data.symbol as string);
	return {
		...data,
		price: fmt(data.price, m.pricePrecision),
		qty: fmt(data.qty, m.qtyPrecision),
	};
}

export function formatTrades(trades: readonly object[]) {
	return trades.map(formatTrade);
}

export function formatUserTrade(trade: object, userId: string) {
	const data = asRecord(trade);
	const formatted = formatTrade(data);
	const isBuyer = data.buyerId === userId;
	const buyerIsMaker = Boolean(data.isBuyerMaker);
	const createdAt = data.createdAt;
	return {
		id: data.id,
		symbol: data.symbol,
		price: formatted.price,
		qty: formatted.qty,
		side: isBuyer ? "BUY" : "SELL",
		isMaker: isBuyer ? buyerIsMaker : !buyerIsMaker,
		orderId: isBuyer ? data.buyOrderId : data.sellOrderId,
		createdAt: createdAt instanceof Date ? createdAt.toISOString() : createdAt,
	};
}

export function formatDepth(depth: object, symbol: string) {
	const data = asRecord(depth);
	const m = getMarket(symbol);
	const formatLevel = (level: { price: string; qty: string }) => ({
		price: fmt(level.price, m.pricePrecision),
		qty: fmt(level.qty, m.qtyPrecision),
	});
	return {
		...data,
		bids: (data.bids as { price: string; qty: string }[]).map(formatLevel),
		asks: (data.asks as { price: string; qty: string }[]).map(formatLevel),
	};
}

export function formatTicker(ticker: object) {
	const data = asRecord(ticker);
	const m = getMarket(data.symbol as string);

	const last = data.lastPrice;
	const open = data.openPrice;

	let priceChange: string | null = null;
	let priceChangePercent: number | null = null;

	if (last != null && open != null) {
		const lastN = BigInt(last as string);
		const openN = BigInt(open as string);
		const diff = lastN - openN;
		const sign = diff < 0n ? "-" : "+";
		const abs = diff < 0n ? -diff : diff;
		priceChange = `${sign}${fromBigInt(abs, m.pricePrecision)}`;
		const lastNum = Number(lastN);
		const openNum = Number(openN);
		priceChangePercent =
			openNum !== 0 ? Math.round(((lastNum - openNum) / openNum) * 10000) / 100 : 0;
	}

	return {
		event: "ticker",
		symbol: data.symbol,
		lastPrice: fmt(last, m.pricePrecision),
		openPrice: fmt(open, m.pricePrecision),
		high: fmt(data.high, m.pricePrecision),
		low: fmt(data.low, m.pricePrecision),
		volume: fmt(data.volume, m.qtyPrecision),
		quoteVolume: fmt(data.quoteVolume, m.pricePrecision + m.qtyPrecision),
		priceChange,
		priceChangePercent,
		timestamp: new Date(
			data.timestamp == null ? Date.now() : Number(data.timestamp),
		).toISOString(),
	};
}

export function formatTickers(tickers: readonly object[]) {
	return tickers.map(formatTicker);
}

export function formatCandle(candle: object) {
	const data = asRecord(candle);
	const m = getMarket(data.symbol as string);
	return {
		...data,
		open: fmt(data.open, m.pricePrecision),
		high: fmt(data.high, m.pricePrecision),
		low: fmt(data.low, m.pricePrecision),
		close: fmt(data.close, m.pricePrecision),
		volume: fmt(data.volume, m.qtyPrecision),
	};
}

export function formatCandles(candles: readonly object[]) {
	return candles.map(formatCandle);
}

export function formatBalance(
	balance: Record<string, { available: bigint; locked: bigint }>,
) {
	const formatted: Record<string, Record<string, string | number | null>> = {};
	for (const [asset, values] of Object.entries(balance)) {
		const prec = assetPrecision.get(asset) ?? 0;
		formatted[asset] = {
			available: fmt(values.available, prec),
			locked: fmt(values.locked, prec),
		};
	}
	return formatted;
}

export function formatCancel(result: object) {
	const data = asRecord(result);
	const m = getMarket(data.symbol as string);
	return {
		id: data.id as string,
		symbol: data.symbol,
		status: data.status,
		side: data.side,
		qty: fmt(data.qty, m.qtyPrecision),
		filledQty: fmt(data.filledQty, m.qtyPrecision),
		releasedFunds: fmt(data.releasedFunds, m.pricePrecision),
	};
}
