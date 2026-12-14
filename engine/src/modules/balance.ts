import type { EventsModule } from "./event";
import type { MarketsModule } from "./market";
import type { OrderbookModule } from "./orderbook";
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

export function createBalances({
	markets,
	orderbook,
	events,
}: {
	markets: MarketsModule;
	orderbook: OrderbookModule;
	events: EventsModule;
}) {
	const balances = new Map<string, UserBalance>();
	const appliedCredits = new Set<string>();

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

		events.emit({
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

	function deposit(
		userId: string,
		asset: string,
		amount: bigint,
		meta?: { reason?: BalanceChangeReason; referenceId?: string | null },
	) {
		markets.requireAsset(asset);
		const userBalance = balances.get(userId) ?? {};
		balances.set(userId, userBalance);
		const assetBalance = ensureAssetBalance(userBalance, asset);
		assetBalance.available += amount;

		emitBalanceChanged(
			userId,
			asset,
			amount,
			0n,
			meta?.reason ?? "deposited",
			meta?.referenceId ?? null,
		);
		return { [asset]: copyBalance(assetBalance) };
	}

	function initialize(userId: string, asset: string, amount: bigint) {
		markets.requireAsset(asset);
		if (!balances.has(userId)) {
			balances.set(userId, { [asset]: { available: amount, locked: 0n } });
			emitBalanceChanged(userId, asset, amount, 0n, "initialized");
		}
		return copyUserBalance(balances.get(userId)!);
	}

	function get(userId: string, asset?: string): UserBalance {
		const userBalance = copyUserBalance(getUserBalance(userId));
		return asset ? (userBalance[asset] ? { [asset]: userBalance[asset] } : {}) : userBalance;
	}

	function credit(creditId: string, userId: string, asset: string, amount: bigint) {
		if (appliedCredits.has(creditId)) {
			return { applied: false, balance: get(userId, asset) };
		}

		deposit(userId, asset, amount, { reason: "credited", referenceId: creditId });
		appliedCredits.add(creditId);

		return { applied: true, balance: get(userId, asset) };
	}

	function lock(order: CreateOrderInput) {
		const { id, userId, side, type, symbol, price, qty } = order;
		const market = markets.get(symbol);
		const userBalance = getUserBalance(userId);
		let locked: bigint;

		if (side === "BUY") {
			const quote = userBalance[market.quoteAsset];
			const scale = qtyScale(market.qtyPrecision);

			if (type === "LIMIT") {
				if (price == null) throw new Error("LIMIT order must have price");
				locked = (price * qty) / scale;
			} else {
				const bestAsk = orderbook.getBestPrice(symbol, "BUY");
				if (bestAsk == null) throw new Error("No liquidity");

				let remainingQty = qty;
				locked = 0n;

				for (const askPrice of orderbook.listPrices(symbol, "asks")) {
					const level = orderbook.getLevel(symbol, "asks", askPrice);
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

			emitBalanceChanged(userId, market.quoteAsset, -locked, locked, "order.locked", id, symbol);

			return { asset: market.quoteAsset, locked };
		}

		const base = userBalance[market.baseAsset];
		if (type === "MARKET" && orderbook.getBestPrice(symbol, "SELL") == null) {
			throw new Error("No liquidity");
		}
		if (!base || base.available < qty) throw new Error("Insufficient balance");

		base.available -= qty;
		base.locked += qty;
		emitBalanceChanged(userId, market.baseAsset, -qty, qty, "order.locked", id, symbol);

		return { asset: market.baseAsset, locked: qty };
	}

	function settleFills(fills: Fill[]) {
		for (const fill of fills) {
			const market = markets.get(fill.symbol);
			const buyerBalance = getUserBalance(fill.buyerId);
			const sellerBalance = getUserBalance(fill.sellerId);

			const buyerQuote = getAssetBalance(buyerBalance, market.quoteAsset);
			const sellerQuote = ensureAssetBalance(sellerBalance, market.quoteAsset);
			const buyerBase = ensureAssetBalance(buyerBalance, market.baseAsset);
			const sellerBase = getAssetBalance(sellerBalance, market.baseAsset);

			const cost = (fill.qty * fill.price) / qtyScale(market.qtyPrecision);

			buyerQuote.locked -= cost;
			sellerQuote.available += cost;
			sellerBase.locked -= fill.qty;
			buyerBase.available += fill.qty;

			emitBalanceChanged(
				fill.buyerId,
				market.quoteAsset,
				0n,
				-cost,
				"fill.settled",
				fill.id,
				fill.symbol,
			);
			emitBalanceChanged(
				fill.buyerId,
				market.baseAsset,
				fill.qty,
				0n,
				"fill.settled",
				fill.id,
				fill.symbol,
			);
			emitBalanceChanged(
				fill.sellerId,
				market.quoteAsset,
				cost,
				0n,
				"fill.settled",
				fill.id,
				fill.symbol,
			);
			emitBalanceChanged(
				fill.sellerId,
				market.baseAsset,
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
		const market = markets.get(symbol);
		const userBalance = getUserBalance(order.userId);

		if (side === "BUY") {
			const quote = getAssetBalance(userBalance, market.quoteAsset);
			const remaining = lockedAmount! - spentAmount;

			if (remaining < 0) throw new Error("Invalid remaining amount");
			if (quote.locked < remaining) throw new Error("Insufficient Locked Balance");
			if (remaining === 0n) return { asset: market.quoteAsset, released: 0n };

			quote.locked -= remaining;
			quote.available += remaining;

			emitBalanceChanged(
				order.userId,
				market.quoteAsset,
				remaining,
				-remaining,
				"order.released",
				id,
				symbol,
			);
			return { asset: market.quoteAsset, released: remaining };
		}

		const base = getAssetBalance(userBalance, market.baseAsset);
		const remainingQty = qty - filledQty;

		if (base.locked < remainingQty) throw new Error("Insufficient Locked Balance");
		if (remainingQty === 0n) return { asset: market.baseAsset, released: 0n };

		base.locked -= remainingQty;
		base.available += remainingQty;

		emitBalanceChanged(
			order.userId,
			market.baseAsset,
			remainingQty,
			-remainingQty,
			"order.released",
			id,
			symbol,
		);
		return { asset: market.baseAsset, released: remainingQty };
	}

	return {
		deposit,
		initialize,
		credit,
		lock,
		settleFills,
		release,
		get,
		list(): Record<string, UserBalance> {
			return Object.fromEntries(
				[...balances.entries()].map(([userId, value]) => [userId, copyUserBalance(value)]),
			);
		},
		setBalance(userId: string, asset: string, value: Balance | null) {
			const userBalance = balances.get(userId) ?? {};
			balances.set(userId, userBalance);
			if (value === null) delete userBalance[asset];
			else userBalance[asset] = copyBalance(value);
		},
		hasAppliedCredit(creditId: string) {
			return appliedCredits.has(creditId);
		},
		reset() {
			balances.clear();
			appliedCredits.clear();
		},
	};
}

export type BalancesModule = ReturnType<typeof createBalances>;
