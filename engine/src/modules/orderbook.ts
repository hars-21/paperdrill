import type { EventsModule } from "./event";
import type { MarketsModule } from "./market";
import type { DepthChange } from "../types/event";
import type { InternalOrder, PriceLevel, RestingOrder } from "../types/domain";

type Side = "bids" | "asks";

interface Book {
	bids: Map<bigint, PriceLevel>;
	asks: Map<bigint, PriceLevel>;
	bestBid: bigint | null;
	bestAsk: bigint | null;
}

export function createOrderbook({
	markets,
	events,
}: {
	markets: MarketsModule;
	events: EventsModule;
}) {
	const books = new Map<string, Book>();
	let depthRevision = 0;

	function getBook(symbol: string): Book {
		markets.get(symbol);
		let book = books.get(symbol);
		if (!book) {
			book = { bids: new Map(), asks: new Map(), bestBid: null, bestAsk: null };
			books.set(symbol, book);
		}
		return book;
	}

	function recomputeBestPrice(book: Book, side: Side) {
		const prices = [...book[side].keys()];
		if (side === "bids") {
			book.bestBid = prices.length > 0 ? prices.reduce((max, p) => (p > max ? p : max)) : null;
		} else {
			book.bestAsk = prices.length > 0 ? prices.reduce((min, p) => (p < min ? p : min)) : null;
		}
	}

	function emitDepthChange(symbol: string, side: Side, price: bigint, qty: bigint) {
		depthRevision += 1;
		events.emit({ type: "depth.changed", symbol, side, price, qty });
	}

	function add(order: InternalOrder): DepthChange | null {
		const { side, type, symbol, price, qty, filledQty } = order;
		if (type === "MARKET" || !price) return null;
		if (qty <= 0 || price <= 0) throw new Error("Invalid qty or price");

		const book = getBook(symbol);
		const marketSide: Side = side === "BUY" ? "bids" : "asks";
		const remainingQty = qty - filledQty;
		const priceLevel = book[marketSide].get(price);

		if (priceLevel) {
			priceLevel.orders.push(order as RestingOrder);
			priceLevel.totalQty += remainingQty;
		} else {
			book[marketSide].set(price, {
				totalQty: remainingQty,
				orders: [order as RestingOrder],
			});
			if (marketSide === "bids") {
				if (book.bestBid === null || price > book.bestBid) book.bestBid = price;
			} else {
				if (book.bestAsk === null || price < book.bestAsk) book.bestAsk = price;
			}
		}

		const change = {
			symbol,
			side: marketSide,
			price,
			qty: priceLevel?.totalQty ?? remainingQty,
		};
		emitDepthChange(change.symbol, change.side, change.price, change.qty);
		return change;
	}

	function remove(order: InternalOrder): DepthChange | null {
		const { id, side, type, symbol, price, qty, filledQty } = order;
		if (type === "MARKET" || !price) return null;
		if (qty <= 0 || price <= 0) throw new Error("Invalid qty or price");

		const book = getBook(symbol);
		const marketSide: Side = side === "BUY" ? "bids" : "asks";
		const priceLevel = book[marketSide].get(price);
		if (!priceLevel) throw new Error("Invalid price");

		priceLevel.orders = priceLevel.orders.filter((restingOrder) => restingOrder.id !== id);
		priceLevel.totalQty -= qty - filledQty;

		if (priceLevel.orders.length === 0) {
			book[marketSide].delete(price);
			if ((marketSide === "bids" ? book.bestBid : book.bestAsk) === price) {
				recomputeBestPrice(book, marketSide);
			}
		}

		emitDepthChange(symbol, marketSide, price, priceLevel.totalQty);
		return { symbol, side: marketSide, price, qty: priceLevel.totalQty };
	}

	function getBestPrice(symbol: string, side: "BUY" | "SELL"): bigint | null {
		const book = getBook(symbol);
		return side === "BUY" ? book.bestAsk : book.bestBid;
	}

	function getLevel(symbol: string, side: Side, price: bigint): PriceLevel | undefined {
		return getBook(symbol)[side].get(price);
	}

	function listPrices(symbol: string, side: Side): bigint[] {
		const prices = [...getBook(symbol)[side].keys()];
		return side === "bids"
			? prices.sort((a, b) => (a > b ? -1 : a < b ? 1 : 0))
			: prices.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
	}

	function settleLevel(symbol: string, side: Side, price: bigint, totalQty: bigint) {
		const book = getBook(symbol);
		const priceLevel = book[side].get(price);
		if (!priceLevel) throw new Error("Invalid price");

		priceLevel.totalQty = totalQty;
		priceLevel.orders = priceLevel.orders.filter((order) => order.filledQty < order.qty);

		if (priceLevel.orders.length === 0) {
			book[side].delete(price);
			if ((side === "bids" ? book.bestBid : book.bestAsk) === price) {
				recomputeBestPrice(book, side);
			}
		}

		emitDepthChange(symbol, side, price, totalQty);
	}

	function getDepth(symbol: string) {
		const book = getBook(symbol);

		const bids = [...book.bids.entries()]
			.map(([price, level]) => ({ price, qty: level.totalQty }))
			.sort((a, b) => (a.price > b.price ? -1 : 1))
			.map(({ price, qty }) => ({ price: price.toString(), qty: qty.toString() }));

		const asks = [...book.asks.entries()]
			.map(([price, level]) => ({ price, qty: level.totalQty }))
			.sort((a, b) => (a.price < b.price ? -1 : 1))
			.map(({ price, qty }) => ({ price: price.toString(), qty: qty.toString() }));

		return {
			symbol,
			bids,
			asks,
			lastUpdateId: depthRevision,
			timestamp: Date.now(),
		};
	}

	return {
		add,
		remove,
		getBestPrice,
		getLevel,
		listPrices,
		settleLevel,
		getDepth,
		reset() {
			books.clear();
			depthRevision = 0;
		},
	};
}

export type OrderbookModule = ReturnType<typeof createOrderbook>;
