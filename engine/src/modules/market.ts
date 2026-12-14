import { ASSETS, ORDERBOOK } from "../store";
import type { Market } from "../types/domain";

export interface MarketMetadata {
	symbol: string;
	baseAsset: string;
	quoteAsset: string;
	pricePrecision: number;
	qtyPrecision: number;
}

export function initMarkets(markets: MarketMetadata[]) {
	for (const key of Object.keys(ORDERBOOK)) delete ORDERBOOK[key];
	ASSETS.clear();

	for (const metadata of markets) {
		ORDERBOOK[metadata.symbol] = {
			baseAsset: metadata.baseAsset,
			quoteAsset: metadata.quoteAsset,
			pricePrecision: metadata.pricePrecision,
			qtyPrecision: metadata.qtyPrecision,
			bestBid: null,
			bestAsk: null,
			bids: new Map(),
			asks: new Map(),
		};

		ASSETS.add(metadata.baseAsset);
		ASSETS.add(metadata.quoteAsset);
	}
}

export function getMarket(symbol: string): Market {
	const market = ORDERBOOK[symbol];
	if (!market) throw new Error(`Unknown market: ${symbol}`);
	return market;
}
