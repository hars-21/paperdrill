import { API_URL } from "./server";

export interface OrderInput {
	type: "LIMIT" | "MARKET";
	side: "BUY" | "SELL";
	symbol: string;
	price?: string;
	qty: string;
}

export interface Order {
	id: string;
	status: "OPEN" | "PARTIALLY_FILLED" | "FILLED" | "CANCELLED";
	filledQty: string;
}

/** A guest account. Each one starts with 10,000 USD. */
export class Guest {
	private constructor(private readonly cookie: string) {}

	static async create() {
		const res = await fetch(`${API_URL}/v1/users/me`);
		const cookie = res.headers.get("set-cookie")?.split(";")[0];
		if (!res.ok || !cookie) throw new Error(`Guest creation failed: ${res.status}`);
		return new Guest(cookie);
	}

	async placeOrder(input: OrderInput, expected: Order["status"]): Promise<Order> {
		const res = await fetch(`${API_URL}/v1/orders`, {
			method: "POST",
			headers: { cookie: this.cookie, "content-type": "application/json" },
			body: JSON.stringify(input),
		});
		const body = await res.json();
		const order = body as Order;
		if (!res.ok || order.status !== expected) {
			throw new Error(`Expected ${expected} order, got ${res.status}: ${JSON.stringify(body)}`);
		}
		return order;
	}

	/** Whether the order has been written to Postgres. */
	async isPersisted(orderId: string) {
		const res = await fetch(`${API_URL}/v1/orders/${orderId}`, {
			headers: { cookie: this.cookie },
		});
		await res.arrayBuffer();
		if (!res.ok && res.status !== 404) throw new Error(`Order lookup failed: ${res.status}`);
		return res.ok;
	}
}
