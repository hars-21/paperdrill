import { createBalance } from "./modules/balance";
import { createEvent } from "./modules/event";
import { createMarket } from "./modules/market";
import { createBook } from "./modules/book";
import { createOrder, type MatchResult } from "./modules/order";
import { createTrade } from "./modules/trade";
import type { Fill, InternalOrder, MarketMetadata, RestingOrder } from "./types/domain";

export interface EngineOptions {
	markets?: MarketMetadata[];
	recentTradesLimit?: number;
}

export function createEngine(options: EngineOptions = {}) {
	const event = createEvent();
	const market = createMarket();
	const book = createBook({ market, event });
	const balance = createBalance({ market, book, event });
	const trade = createTrade({ market, limit: options.recentTradesLimit });

	function match(order: InternalOrder): MatchResult {
		let remainingQty = order.qty - order.filledQty;
		const marketMeta = market.get(order.symbol);
		const affectedOrders: RestingOrder[] = [];
		const fills: Fill[] = [];

		while (remainingQty > 0n) {
			const bestPrice = book.getBestPrice(order.symbol, order.side);
			if (bestPrice === null) break;

			if (order.type === "LIMIT") {
				if (order.price === null) throw new Error("LIMIT order must have price");
				if (
					(order.side === "BUY" && bestPrice > order.price) ||
					(order.side === "SELL" && bestPrice < order.price)
				) {
					break;
				}
			}

			const matchSide = order.side === "BUY" ? "asks" : "bids";
			const priceLevel = book.getLevel(order.symbol, matchSide, bestPrice);
			if (!priceLevel) break;

			while (remainingQty > 0n && priceLevel.orders.length > 0) {
				const restingOrder = priceLevel.orders[0]!;
				const availableQty = restingOrder.qty - restingOrder.filledQty;
				const matchQty = remainingQty >= availableQty ? availableQty : remainingQty;

				restingOrder.filledQty += matchQty;
				order.filledQty += matchQty;
				remainingQty -= matchQty;

				order.status = remainingQty === 0n ? "FILLED" : "PARTIALLY_FILLED";
				restingOrder.status =
					restingOrder.qty === restingOrder.filledQty ? "FILLED" : "PARTIALLY_FILLED";

				const fill: Fill = {
					id: crypto.randomUUID(),
					symbol: order.symbol,
					price: bestPrice,
					qty: matchQty,
					buyOrderId: order.side === "BUY" ? order.id : restingOrder.id,
					sellOrderId: order.side === "BUY" ? restingOrder.id : order.id,
					buyerId: order.side === "BUY" ? order.userId : restingOrder.userId,
					sellerId: order.side === "BUY" ? restingOrder.userId : order.userId,
					isBuyerMaker: order.side !== "BUY",
					createdAt: Date.now(),
				};

				const cost = (bestPrice * matchQty) / 10n ** BigInt(marketMeta.qtyPrecision);
				if (order.side === "BUY") order.spentAmount += cost;
				else restingOrder.spentAmount += cost;

				trade.record(fill);
				fills.push(fill);
				priceLevel.totalQty -= matchQty;

				if (matchQty >= availableQty) {
					priceLevel.orders.shift();
				}

				if (!affectedOrders.some((affected) => affected.id === restingOrder.id)) {
					affectedOrders.push(restingOrder);
				}
			}

			book.settleLevel(order.symbol, matchSide, bestPrice, priceLevel.totalQty);
		}

		if (remainingQty > 0n && order.type === "LIMIT") {
			book.add(order);
		}

		return {
			fills,
			finalStatus: order.status,
			finalFilledQty: order.filledQty,
			affectedOrders,
		};
	}

	const order = createOrder({ market, balance, book, event, match });

	if (options.markets) market.configure(options.markets);

	return {
		market: {
			configure: market.configure,
			get: market.get,
			list: market.list,
			has: market.has,
		},
		balance: {
			get: balance.get,
			deposit: balance.deposit,
			initialize: balance.initialize,
			restore: balance.restore,
		},
		order: {
			place: order.place,
			cancel: order.cancel,
			get: order.get,
			listOpen: order.listOpen,
			restore: order.restore,
		},
		trade: {
			list: trade.list,
			restore(fills: readonly Fill[]) {
				for (const fill of fills) trade.record(fill);
			},
		},
		book: {
			getDepth: book.getDepth,
		},
		event: {
			on: event.on,
			onAny: event.onAny,
		},
		reset() {
			book.reset();
			balance.reset();
			trade.reset();
			order.reset();
		},
	};
}

export type Engine = ReturnType<typeof createEngine>;
