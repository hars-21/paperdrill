import { afterAll, beforeAll, expect, test } from "bun:test";

// Runs the real API against a separate "paperdrill_test" database on the same Postgres server.
// Every test uses a new guest, so the database does not need to be cleaned between runs.
const PORT = "8001";
const BASE_URL = `http://localhost:${PORT}`;
const API_DIR = `${import.meta.dir}/../..`;

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");
const databaseUrl = new URL(process.env.DATABASE_URL);
databaseUrl.pathname = "/paperdrill_test";

const env = {
	...process.env,
	NODE_ENV: "test",
	PORT,
	DATABASE_URL: databaseUrl.toString(),
	CORS_ORIGIN: "http://localhost:3000",
	GUEST_SECRET: "integration-tests-only-secret",
	RATE_LIMIT_ENABLED: "false",
	LOG_LEVEL: "info",
	SENTRY_DSN: "",
};

let server: Bun.Subprocess | undefined;

async function run(...cmd: string[]) {
	const child = Bun.spawn(cmd, { cwd: API_DIR, env, stdout: "ignore", stderr: "inherit" });
	if ((await child.exited) !== 0) throw new Error(`Command failed: ${cmd.join(" ")}`);
}

/** Retry until the check returns a value; order history is written to Postgres asynchronously. */
async function waitFor<T>(check: () => Promise<T | undefined | false>): Promise<T> {
	const deadline = Date.now() + 10_000;
	while (Date.now() < deadline) {
		const result = await check();
		if (result) return result;
		await Bun.sleep(50);
	}
	throw new Error("Timed out waiting for condition");
}

async function startServer() {
	const child = Bun.spawn(["bun", "src/index.ts"], {
		cwd: API_DIR,
		env,
		stdout: "ignore",
		stderr: "inherit",
	});
	server = child;
	await waitFor(async () => {
		if (child.exitCode !== null) throw new Error("API exited during startup");
		return fetch(`${BASE_URL}/health`).then(
			(res) => res.ok,
			() => false,
		);
	});
}

async function stopServer() {
	server?.kill("SIGTERM");
	await server?.exited;
}

async function createGuest() {
	const res = await fetch(`${BASE_URL}/v1/users/me`);
	const { id } = (await res.json()) as { id: string };
	const cookie = res.headers.get("set-cookie")!.split(";")[0]!;

	async function request(method: string, path: string, body?: unknown) {
		const response = await fetch(`${BASE_URL}/v1${path}`, {
			method,
			headers: { cookie, "content-type": "application/json" },
			body: body ? JSON.stringify(body) : undefined,
		});
		return { status: response.status, body: (await response.json()) as any };
	}

	return { id, cookie, request };
}

// Far below the starter liquidity, so it never fills. Locks 100.00 USD.
const restingOrder = { type: "LIMIT", side: "BUY", symbol: "BTC_USD", price: "1000.00", qty: "0.1" };

beforeAll(async () => {
	await run("bun", "prisma", "migrate", "deploy");
	await run("bun", "prisma/seed.ts");
	await startServer();
}, 60_000);

afterAll(stopServer, 15_000);

test("a new guest gets a starter balance and keeps their account", async () => {
	const guest = await createGuest();

	expect((await guest.request("GET", "/users/me")).body).toEqual({ id: guest.id });
	expect((await guest.request("GET", "/balances")).body).toEqual({
		USD: { available: "10000.00", locked: "0.00" },
	});
});

test("a limit order locks funds until it is cancelled", async () => {
	const guest = await createGuest();

	const order = await guest.request("POST", "/orders", restingOrder);
	expect(order.status).toBe(201);
	expect(order.body.status).toBe("OPEN");
	expect((await guest.request("GET", "/orders/open")).body).toHaveLength(1);
	expect((await guest.request("GET", "/balances")).body.USD).toEqual({
		available: "9900.00",
		locked: "100.00",
	});

	const cancelled = await guest.request("DELETE", `/orders/${order.body.id}`);
	expect(cancelled.status).toBe(200);
	expect(cancelled.body.status).toBe("CANCELLED");
	expect((await guest.request("GET", "/orders/open")).body).toEqual([]);
	expect((await guest.request("GET", "/balances")).body.USD).toEqual({
		available: "10000.00",
		locked: "0.00",
	});
});

test("a market order fills, updates balances and is saved to history", async () => {
	const guest = await createGuest();

	const order = await guest.request("POST", "/orders", {
		type: "MARKET",
		side: "BUY",
		symbol: "BTC_USD",
		qty: "0.01",
	});
	expect(order.status).toBe(201);
	expect(order.body).toMatchObject({ status: "FILLED", filledQty: "0.0100" });

	// Best starter ask is 65325.00, so 0.01 BTC costs 653.25 USD.
	expect((await guest.request("GET", "/balances")).body).toEqual({
		USD: { available: "9346.75", locked: "0.00" },
		BTC: { available: "0.0100", locked: "0.0000" },
	});

	const trade = await waitFor(async () => (await guest.request("GET", "/trades")).body[0]);
	expect(trade).toMatchObject({
		orderId: order.body.id,
		side: "BUY",
		price: "65325.00",
		qty: "0.0100",
	});

	const saved = await waitFor(async () => {
		const { body } = await guest.request("GET", `/orders/${order.body.id}`);
		return body.status === "FILLED" && body;
	});
	expect(saved.filledQty).toBe("0.0100");
});

test("websocket sends account updates only to their owner", async () => {
	const owner = await createGuest();
	const other = await createGuest();
	const channel = `account:${owner.id}`;

	async function subscribe(cookie: string) {
		const messages: any[] = [];
		// Bun's WebSocket accepts headers, unlike the browser one.
		const socket = new WebSocket(BASE_URL.replace("http", "ws"), { headers: { cookie } } as any);
		socket.onmessage = (event) => messages.push(JSON.parse(String(event.data)));
		await new Promise((resolve, reject) => {
			socket.onopen = resolve;
			socket.onerror = reject;
		});
		// The invalid message is answered after SUBSCRIBE is handled, so we know it is active.
		socket.send(JSON.stringify({ method: "SUBSCRIBE", params: [channel] }));
		socket.send("ping");
		await waitFor(async () => messages.some((message) => message.error === "Invalid JSON"));
		return { socket, messages };
	}

	const ownerWs = await subscribe(owner.cookie);
	const otherWs = await subscribe(other.cookie);

	try {
		const order = await owner.request("POST", "/orders", restingOrder);
		const update = await waitFor(async () =>
			ownerWs.messages.find((message) => message.event === "order.created"),
		);

		expect(update).toMatchObject({ channel, order: { id: order.body.id, status: "OPEN" } });
		expect(otherWs.messages).toContainEqual({ error: "SUBSCRIPTION_FORBIDDEN", channel });
		expect(otherWs.messages.some((message) => message.event)).toBe(false);
	} finally {
		ownerWs.socket.close();
		otherWs.socket.close();
	}
});

test("invalid orders are rejected", async () => {
	const guest = await createGuest();

	const invalid = await guest.request("POST", "/orders", { ...restingOrder, qty: "abc" });
	expect(invalid.status).toBe(400);
	expect(invalid.body.error.code).toBe("VALIDATION_ERROR");
});

test("an order the guest cannot afford is rejected", async () => {
	const guest = await createGuest();

	const res = await guest.request("POST", "/orders", { ...restingOrder, qty: "100" });
	expect(res.status).toBe(422);
	expect(res.body.error.code).toBe("INSUFFICIENT_BALANCE");
});

test("cancelling an unknown order returns 404", async () => {
	const guest = await createGuest();

	const res = await guest.request("DELETE", "/orders/unknown");
	expect(res.status).toBe(404);
	expect(res.body.error.code).toBe("ORDER_NOT_FOUND");
});

test("a restart keeps balances and refunds open orders", async () => {
	const guest = await createGuest();
	const order = await guest.request("POST", "/orders", restingOrder);

	await stopServer();
	await startServer();

	expect((await guest.request("GET", "/balances")).body).toEqual({
		USD: { available: "10000.00", locked: "0.00" },
	});
	expect((await guest.request("GET", `/orders/${order.body.id}`)).body.status).toBe("CANCELLED");
}, 30_000);

test("a restart refunds the unfilled part of a partly filled order", async () => {
	const buyer = await createGuest();
	const seller = await createGuest();
	const order = { type: "LIMIT", symbol: "BTC_USD", price: "65000.00" };

	// The buyer's bid is the best one, so the seller fills 0.01 of its 0.1 BTC.
	await buyer.request("POST", "/orders", { ...order, side: "BUY", qty: "0.1" });
	await seller.request("POST", "/orders", {
		type: "MARKET",
		side: "BUY",
		symbol: "BTC_USD",
		qty: "0.01",
	});
	const sale = await seller.request("POST", "/orders", { ...order, side: "SELL", qty: "0.01" });
	expect(sale.body.status).toBe("FILLED");

	await stopServer();
	await startServer();

	expect((await buyer.request("GET", "/balances")).body).toEqual({
		USD: { available: "9350.00", locked: "0.00" },
		BTC: { available: "0.0100", locked: "0.0000" },
	});
}, 30_000);
