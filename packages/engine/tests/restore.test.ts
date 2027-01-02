import { expect, test } from "bun:test";
import { createEngine } from "../src/engine";
import type { MarketMetadata } from "../src/types/domain";

const markets: MarketMetadata[] = [
	{ symbol: "BTC_USD", baseAsset: "BTC", quoteAsset: "USD", pricePrecision: 2, qtyPrecision: 4 },
];
const SCALE = 10n ** 4n;
const PRICE = 6500000n; // 65000.00
const QTY = SCALE; // 1.0000 BTC

function setup() {
	const engine = createEngine({ markets });
	engine.balance.restore([
		{ userId: "seller", asset: "BTC", available: 2n * SCALE, locked: 0n },
		{ userId: "buyer", asset: "USD", available: 3500n * 100n, locked: 65000n * 100n },
	]);
	engine.order.restore([
		{
			id: "restored-bid",
			userId: "buyer",
			side: "BUY",
			type: "LIMIT",
			symbol: "BTC_USD",
			price: PRICE,
			qty: QTY,
			filledQty: 0n,
			status: "OPEN",
			lockedAmount: 65000n * 100n,
			spentAmount: 0n,
			averagePrice: null,
			createdAt: 1_700_000_000_000,
		},
	]);
	return engine;
}

test("restore rebuilds balances and resting orders in the book", () => {
	const engine = setup();

	expect(engine.balance.get("buyer")).toEqual({
		USD: { available: 3500n * 100n, locked: 65000n * 100n },
	});
	expect(engine.book.getDepth("BTC_USD").bids).toEqual([{ price: "6500000", qty: "10000" }]);
	expect(engine.order.listOpen("buyer")).toHaveLength(1);
});

test("a restored order can be filled and the remainder released on cancel", () => {
	const engine = setup();

	const sale = engine.order.place({
		id: "sale",
		userId: "seller",
		side: "SELL",
		type: "MARKET",
		symbol: "BTC_USD",
		price: null,
		qty: (QTY / 2n).toString(),
	});
	expect(sale.status).toBe("FILLED");
	expect(sale.fills).toHaveLength(1);
	expect(engine.balance.get("buyer").BTC?.available).toBe(QTY / 2n);
	expect(engine.balance.get("buyer").USD?.locked).toBe(32500n * 100n);

	const remaining = engine.order.cancel("buyer", "restored-bid");
	expect(remaining.status).toBe("CANCELLED");
	expect(engine.balance.get("buyer").USD).toEqual({
		available: 36000n * 100n,
		locked: 0n,
	});
	expect(engine.book.getDepth("BTC_USD").bids).toEqual([]);
});

test("balance restore ignores assets outside the configured markets", () => {
	const engine = createEngine({ markets });
	engine.balance.restore([
		{ userId: "buyer", asset: "USD", available: 100n, locked: 5n },
		{ userId: "buyer", asset: "UNKNOWN", available: 999n, locked: 0n },
	]);

	expect(engine.balance.get("buyer")).toEqual({
		USD: { available: 100n, locked: 5n },
	});
});
