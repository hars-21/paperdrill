import type { EventModule } from "./event";
import type { MarketModule } from "./market";
import type { BookModule } from "./book";
import type { BalanceChangeReason } from "../types/event";
import type { Balance, CreateOrderInput, Fill, InternalOrder, UserBalance } from "../types/domain";

function qtyScale(qtyPrecision: number): bigint {
	return 10n ** BigInt(qtyPrecision);
}

function copyBalance(balance: Balance): Balance {
	return { available: balance.available, locked: balance.locked };
}

function copyUserBalance(balance: UserBalance): UserBalance {
	return Object.fromEntries(
		Object.entries(balance).map(([asset, value]) => [asset, copyBalance(value)]),
	);
}

export function createBalance({
	market,
	book,
	event,
}: {
	market: MarketModule;
	book: BookModule;
	event: EventModule;
}) {
	const balances = new Map<string, UserBalance>();

	function getUserBalance(userId: string): UserBalance {
		return balances.get(userId) ?? {};
	}

	function getAssetBalance(balance: UserBalance, asset: string): Balance {
		const assetBalance = balance[asset];
		if (!assetBalance) throw new Error(`Missing balance for asset: ${asset}`);
		return assetBalance;
	}

	function ensureAssetBalance(balance: UserBalance, asset: string): Balance {
		return (balance[asset] ??= { available: 0n, locked: 0n });
	}

	function emitBalanceChanged(
		userId: string,
		asset: string,
		deltaAvailable: bigint,
		deltaLocked: bigint,
		reason: BalanceChangeReason,
		referenceId: string | null = null,
		symbol: string | null = null,
	) {
		const balance = balances.get(userId)?.[asset];
		if (!balance) return;
		if (deltaAvailable === 0n && deltaLocked === 0n) return;

		event.emit({
			type: "balance.changed",
			userId,
			asset,
			available: balance.available,
			locked: balance.locked,
			deltaAvailable,
			deltaLocked,
			reason,
			referenceId,
			symbol,
			occurredAt: Date.now(),
		});
	}

	function deposit(userId: string, asset: string, amount: bigint): Balance {
		market.requireAsset(asset);
		const userBalance = balances.get(userId) ?? {};
		balances.set(userId, userBalance);
		const assetBalance = ensureAssetBalance(userBalance, asset);
		assetBalance.available += amount;

		emitBalanceChanged(userId, asset, amount, 0n, "deposited");
		return copyBalance(assetBalance);
	}

	function initialize(userId: string, asset: string, amount: bigint): Balance {
		market.requireAsset(asset);
		if (!balances.has(userId)) {
			balances.set(userId, { [asset]: { available: amount, locked: 0n } });
			emitBalanceChanged(userId, asset, amount, 0n, "initialized");
		}
		return copyBalance(getUserBalance(userId)[asset]!);
	}

	function get(userId: string): UserBalance;
	function get(userId: string, asset: string): Balance | null;
	function get(userId: string, asset?: string): UserBalance | Balance | null {
		const userBalance = copyUserBalance(getUserBalance(userId));
		if (!asset) return userBalance;
		return userBalance[asset] ?? null;
	}

	function lock(order: CreateOrderInput) {
		const { id, userId, side, type, symbol, price, qty } = order;
		const marketMeta = market.get(symbol);
		const userBalance = getUserBalance(userId);
		let locked: bigint;

		if (side === "BUY") {
			const quote = userBalance[marketMeta.quoteAsset];
			const scale = qtyScale(marketMeta.qtyPrecision);

			if (type === "LIMIT") {
				if (price == null) throw new Error("LIMIT order must have price");
				locked = (price * qty) / scale;
			} else {
				const bestAsk = book.getBestPrice(symbol, "BUY");
				if (bestAsk == null) throw new Error("No liquidity");

				let remainingQty = qty;
				locked = 0n;

				for (const askPrice of book.listPrices(symbol, "asks")) {
					const level = book.getLevel(symbol, "asks", askPrice);
					if (!level) continue;

					for (const restingOrder of level.orders) {
						const availableQty = restingOrder.qty - restingOrder.filledQty;
						const fillQty = remainingQty < availableQty ? remainingQty : availableQty;
						locked += (askPrice * fillQty) / scale;
						remainingQty -= fillQty;
						if (remainingQty === 0n) break;
					}
					if (remainingQty === 0n) break;
				}
			}

			if (!quote || quote.available < locked) throw new Error("Insufficient balance");
			quote.available -= locked;
			quote.locked += locked;

			emitBalanceChanged(
				userId,
				marketMeta.quoteAsset,
				-locked,
				locked,
				"order.locked",
				id,
				symbol,
			);
			return { asset: marketMeta.quoteAsset, locked };
		}

		const base = userBalance[marketMeta.baseAsset];
		if (type === "MARKET" && book.getBestPrice(symbol, "SELL") == null) {
			throw new Error("No liquidity");
		}
		if (!base || base.available < qty) throw new Error("Insufficient balance");

		base.available -= qty;
		base.locked += qty;
		emitBalanceChanged(userId, marketMeta.baseAsset, -qty, qty, "order.locked", id, symbol);

		return { asset: marketMeta.baseAsset, locked: qty };
	}

	function settleFills(fills: Fill[]) {
		for (const fill of fills) {
			const marketMeta = market.get(fill.symbol);
			const buyerBalance = getUserBalance(fill.buyerId);
			const sellerBalance = getUserBalance(fill.sellerId);

			const buyerQuote = getAssetBalance(buyerBalance, marketMeta.quoteAsset);
			const sellerQuote = ensureAssetBalance(sellerBalance, marketMeta.quoteAsset);
			const buyerBase = ensureAssetBalance(buyerBalance, marketMeta.baseAsset);
			const sellerBase = getAssetBalance(sellerBalance, marketMeta.baseAsset);

			const cost = (fill.qty * fill.price) / qtyScale(marketMeta.qtyPrecision);

			buyerQuote.locked -= cost;
			sellerQuote.available += cost;
			sellerBase.locked -= fill.qty;
			buyerBase.available += fill.qty;

			emitBalanceChanged(
				fill.buyerId,
				marketMeta.quoteAsset,
				0n,
				-cost,
				"fill.settled",
				fill.id,
				fill.symbol,
			);
			emitBalanceChanged(
				fill.buyerId,
				marketMeta.baseAsset,
				fill.qty,
				0n,
				"fill.settled",
				fill.id,
				fill.symbol,
			);
			emitBalanceChanged(
				fill.sellerId,
				marketMeta.quoteAsset,
				cost,
				0n,
				"fill.settled",
				fill.id,
				fill.symbol,
			);
			emitBalanceChanged(
				fill.sellerId,
				marketMeta.baseAsset,
				0n,
				-fill.qty,
				"fill.settled",
				fill.id,
				fill.symbol,
			);
		}
	}

	function release(order: InternalOrder) {
		const { id, side, symbol, qty, filledQty, lockedAmount, spentAmount } = order;
		const marketMeta = market.get(symbol);
		const userBalance = getUserBalance(order.userId);

		if (side === "BUY") {
			const quote = getAssetBalance(userBalance, marketMeta.quoteAsset);
			const remaining = lockedAmount! - spentAmount;

			if (remaining < 0) throw new Error("Invalid remaining amount");
			if (quote.locked < remaining) throw new Error("Insufficient Locked Balance");
			if (remaining === 0n) return { asset: marketMeta.quoteAsset, released: 0n };

			quote.locked -= remaining;
			quote.available += remaining;

			emitBalanceChanged(
				order.userId,
				marketMeta.quoteAsset,
				remaining,
				-remaining,
				"order.released",
				id,
				symbol,
			);
			return { asset: marketMeta.quoteAsset, released: remaining };
		}

		const base = getAssetBalance(userBalance, marketMeta.baseAsset);
		const remainingQty = qty - filledQty;

		if (base.locked < remainingQty) throw new Error("Insufficient Locked Balance");
		if (remainingQty === 0n) return { asset: marketMeta.baseAsset, released: 0n };

		base.locked -= remainingQty;
		base.available += remainingQty;

		emitBalanceChanged(
			order.userId,
			marketMeta.baseAsset,
			remainingQty,
			-remainingQty,
			"order.released",
			id,
			symbol,
		);
		return { asset: marketMeta.baseAsset, released: remainingQty };
	}

	function restore(
		rows: readonly { userId: string; asset: string; available: bigint; locked: bigint }[],
	) {
		balances.clear();
		for (const row of rows) {
			if (!market.hasAsset(row.asset)) continue;
			let userBalance = balances.get(row.userId);
			if (!userBalance) {
				userBalance = {};
				balances.set(row.userId, userBalance);
			}
			userBalance[row.asset] = { available: row.available, locked: row.locked };
		}
	}

	return {
		deposit,
		initialize,
		get,
		restore,
		// internal (used by order module / tests)
		lock,
		settleFills,
		release,
		reset() {
			balances.clear();
		},
	};
}

export type BalanceModule = ReturnType<typeof createBalance>;
