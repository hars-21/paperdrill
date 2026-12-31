import { arch, cpus, platform } from "node:os";
import { createEngine } from "@paperdrill/engine";
import { Guest, type OrderInput } from "./client";
import { config } from "./config";
import { formatLatency, runLoad } from "./metrics";
import { WS_URL, startServer } from "./server";

// Never reaches the starter liquidity, so it stays open. Locks 0.01 USD.
const restingOrder: OrderInput = {
	type: "LIMIT",
	side: "BUY",
	symbol: "BTC_USD",
	price: "1.00",
	qty: "0.01",
};

function report(title: string, ...lines: string[]) {
	console.log(`\n${title}`);
	for (const line of lines) console.log(`  ${line}`);
}

/**
 * Orders are answered from memory and saved to Postgres through a queue. Place one more order and
 * wait for it to be saved, which shows how far behind the queue was. This also stops leftover
 * writes from slowing down the next benchmark.
 */
async function drainPersistence() {
	const guest = await Guest.create();
	const startedAt = performance.now();
	const order = await guest.placeOrder(restingOrder, "OPEN");
	while (!(await guest.isPersisted(order.id))) {
		if (performance.now() - startedAt > 300_000) throw new Error("Persistence did not catch up");
		await Bun.sleep(20);
	}
	return `Postgres caught up ${((performance.now() - startedAt) / 1000).toFixed(2)} s after the last order`;
}

function benchmarkEngine() {
	const engine = createEngine({
		markets: [
			{
				symbol: "BTC_USD",
				baseAsset: "BTC",
				quoteAsset: "USD",
				pricePrecision: 2,
				qtyPrecision: 4,
			},
		],
		recentTradesLimit: 5000,
	});
	engine.balance.deposit("seller", "BTC", 10n ** 18n);
	engine.balance.deposit("buyer", "USD", 10n ** 18n);

	const pairs = Math.ceil(config.engineOrders / 2);
	const order = { type: "LIMIT", symbol: "BTC_USD", price: "6500000", qty: "100" } as const;

	const startedAt = performance.now();
	for (let i = 0; i < pairs; i++) {
		engine.order.place({ ...order, id: `sell-${i}`, userId: "seller", side: "SELL" });
		const taker = engine.order.place({ ...order, id: `buy-${i}`, userId: "buyer", side: "BUY" });
		if (taker.status !== "FILLED") throw new Error(`Engine order was ${taker.status}`);
	}
	const elapsedMs = performance.now() - startedAt;

	report(
		"Engine only (no HTTP or database)",
		`${pairs * 2} orders, ${pairs} fills | ${(((pairs * 2) / elapsedMs) * 1000).toFixed(0)} orders/sec`,
	);
}

async function benchmarkUnmatchedOrders() {
	const guest = await Guest.create();
	// Spread over 100 price levels, from 1.00 to 1.99.
	const place = (index: number) =>
		guest.placeOrder({ ...restingOrder, price: (1 + (index % 100) / 100).toFixed(2) }, "OPEN");

	await runLoad(500, config.httpConcurrency, place);
	await drainPersistence();

	const result = await runLoad(config.unmatchedOrders, config.httpConcurrency, place);
	report(
		"Unmatched limit orders",
		`${config.unmatchedOrders} orders | ${result.perSecond.toFixed(0)} orders/sec | ${formatLatency(result.latencies)}`,
		await drainPersistence(),
	);
}

async function benchmarkMatchedOrders() {
	const guests = await Promise.all(Array.from({ length: 10 }, () => Guest.create()));

	// Each order takes a small part of the best starter ask, so it has exactly one fill.
	const result = await runLoad(config.matchedOrders, config.httpConcurrency, (index) =>
		guests[index % guests.length]!.placeOrder(
			{ type: "LIMIT", side: "BUY", symbol: "BTC_USD", price: "65325.00", qty: "0.0001" },
			"FILLED",
		),
	);
	report(
		"Matched limit orders (one fill each)",
		`${config.matchedOrders} orders | ${result.perSecond.toFixed(0)} orders/sec | ${formatLatency(result.latencies)}`,
		await drainPersistence(),
	);
}

async function benchmarkSweep() {
	const [maker, taker] = await Promise.all([Guest.create(), Guest.create()]);
	const qty = (config.sweepOrders / 1000).toFixed(3);

	// Guests start with USD only, so the taker first buys the ETH it is going to sell.
	await taker.placeOrder({ type: "MARKET", side: "BUY", symbol: "ETH_USD", qty }, "FILLED");
	await runLoad(config.sweepOrders, config.httpConcurrency, () =>
		maker.placeOrder(
			{ type: "LIMIT", side: "BUY", symbol: "ETH_USD", price: "3500.00", qty: "0.001" },
			"OPEN",
		),
	);
	await drainPersistence();

	const startedAt = performance.now();
	await taker.placeOrder(
		{ type: "LIMIT", side: "SELL", symbol: "ETH_USD", price: "3500.00", qty },
		"FILLED",
	);
	const elapsedMs = performance.now() - startedAt;

	report(
		"Single-order sweep",
		`1 order filled ${config.sweepOrders} resting orders in ${elapsedMs.toFixed(1)} ms`,
		await drainPersistence(),
	);
}

function withTimeout<T>(promise: Promise<T>, description: string) {
	return Promise.race([
		promise,
		Bun.sleep(10_000).then(() => {
			throw new Error(`Timed out waiting for ${description}`);
		}),
	]);
}

async function benchmarkWebSockets() {
	const guest = await Guest.create();
	const latencies: number[] = [];
	let price = "";
	let sentAt = 0;
	let received = 0;
	let onAllReceived = () => {};

	function connect() {
		return new Promise<WebSocket>((resolve, reject) => {
			const socket = new WebSocket(WS_URL);
			socket.onerror = () => reject(new Error("WebSocket failed to connect"));
			socket.onopen = () => {
				// The API does not confirm subscriptions, but it does reject private channels.
				// That reply arrives after the depth subscription is active.
				socket.send(
					JSON.stringify({ method: "SUBSCRIBE", params: ["depth:BTC_USD", "account:none"] }),
				);
			};
			socket.onmessage = (event) => {
				const message = JSON.parse(String(event.data));
				if (message.error === "SUBSCRIPTION_FORBIDDEN") return resolve(socket);
				if (message.bids?.[0]?.price !== price) return;
				latencies.push(performance.now() - sentAt);
				if (++received === config.wsConnections) onAllReceived();
			};
		});
	}

	const connectStartedAt = performance.now();
	const sockets = await withTimeout(
		Promise.all(Array.from({ length: config.wsConnections }, connect)),
		"WebSocket connections",
	);
	const connectMs = performance.now() - connectStartedAt;

	for (let i = 0; i < config.wsUpdates; i++) {
		const allReceived = new Promise<void>((resolve) => (onAllReceived = resolve));
		received = 0;
		price = (10 + i / 100).toFixed(2);
		sentAt = performance.now();
		await guest.placeOrder({ ...restingOrder, price }, "OPEN");
		await withTimeout(allReceived, "depth updates");
	}

	for (const socket of sockets) socket.close();

	report(
		"WebSocket fan-out",
		`${config.wsConnections} connections opened and subscribed in ${connectMs.toFixed(1)} ms`,
		`${config.wsUpdates} updates to every connection | ${formatLatency(latencies)}`,
	);
}

console.log("PaperDrill benchmark");
console.log(
	`  Bun ${Bun.version} | ${platform()} ${arch()} | ${cpus().length} cores | ${cpus()[0]?.model ?? "unknown CPU"}`,
);
console.log(`  HTTP concurrency ${config.httpConcurrency}`);

benchmarkEngine();

const stopServer = await startServer();
try {
	await benchmarkUnmatchedOrders();
	await benchmarkMatchedOrders();
	await benchmarkSweep();
	await benchmarkWebSockets();
} finally {
	await stopServer();
}

console.log("\nAll benchmarks completed.");
process.exit(0);
