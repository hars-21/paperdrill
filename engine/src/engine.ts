import { createBalances } from "./modules/balance";
import { createEvents } from "./modules/event";
import { createMarkets } from "./modules/market";
import { createOrderbook } from "./modules/orderbook";
import { createOrders, type MatchResult } from "./modules/order";
import { createTrades } from "./modules/trade";
import type { Fill, InternalOrder, MarketMetadata, RestingOrder } from "./types/domain";

export interface EngineOptions {
	markets?: MarketMetadata[];
	recentTradesLimit?: number;
}

export function createEngine(options: EngineOptions = {}) {
	const events = createEvents();
	const markets = createMarkets();
	const orderbook = createOrderbook({ markets, events });
	const balances = createBalances({ markets, orderbook, events });
	const trades = createTrades({ markets, limit: options.recentTradesLimit });

	// Central matching logic
	function match(order: InternalOrder): MatchResult {
		let remainingQty = order.qty - order.filledQty;
		const market = markets.get(order.symbol);
		const affectedOrders: RestingOrder[] = [];
		const fills: Fill[] = [];

		while (remainingQty > 0n) {
			const bestPrice = orderbook.getBestPrice(order.symbol, order.side);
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
			const priceLevel = orderbook.getLevel(order.symbol, matchSide, bestPrice);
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

				const cost = (bestPrice * matchQty) / 10n ** BigInt(market.qtyPrecision);
				if (order.side === "BUY") order.spentAmount += cost;
				else restingOrder.spentAmount += cost;

				trades.record(fill);
				fills.push(fill);
				priceLevel.totalQty -= matchQty;

				if (matchQty >= availableQty) {
					priceLevel.orders.shift();
				}

				if (!affectedOrders.some((affected) => affected.id === restingOrder.id)) {
					affectedOrders.push(restingOrder);
				}
			}

			orderbook.settleLevel(order.symbol, matchSide, bestPrice, priceLevel.totalQty);
		}

		if (remainingQty > 0n && order.type === "LIMIT") {
			orderbook.add(order);
		}

		return {
			fills,
			finalStatus: order.status,
			finalFilledQty: order.filledQty,
			affectedOrders,
		};
	}

	const orders = createOrders({ markets, balances, orderbook, events, match });

	if (options.markets) markets.configure(options.markets);

	return {
		orders,
		trades,
		balances,
		orderbook,
		markets,
		events,
		configure(metadata: MarketMetadata[]) {
			markets.configure(metadata);
			orderbook.reset();
			balances.reset();
			trades.reset();
			orders.reset();
			events.clearEvents();
		},
		reset() {
			markets.reset();
			orderbook.reset();
			balances.reset();
			trades.reset();
			orders.reset();
			events.clearEvents();
		},
	};
}

export type Engine = ReturnType<typeof createEngine>;
