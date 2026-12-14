import type { MarketMetadata } from "../types/domain";

export function createMarkets() {
	const markets = new Map<string, MarketMetadata>();
	const assets = new Set<string>();

	function configure(metadata: MarketMetadata[]) {
		markets.clear();
		assets.clear();

		for (const item of metadata) {
			markets.set(item.symbol, item);
			assets.add(item.baseAsset);
			assets.add(item.quoteAsset);
		}
	}

	function get(symbol: string): MarketMetadata {
		const market = markets.get(symbol);
		if (!market) throw new Error(`Unknown market: ${symbol}`);
		return market;
	}

	function requireAsset(asset: string) {
		if (!assets.has(asset)) throw new Error(`Unknown asset: ${asset}`);
	}

	return {
		configure,
		get,
		requireAsset,
		hasAsset(asset: string) {
			return assets.has(asset);
		},
		list(): readonly MarketMetadata[] {
			return [...markets.values()];
		},
		reset() {
			markets.clear();
			assets.clear();
		},
	};
}

export type MarketsModule = ReturnType<typeof createMarkets>;
