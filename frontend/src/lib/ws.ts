import { config } from "./env";

type Handler = (data: unknown) => void;

const MAX_RETRIES = 5;
const BACKOFF_BASE_MS = 1000;

function messageChannel(data: Record<string, unknown>) {
	if (typeof data.channel === "string") return data.channel;
	if (data.event) return `${data.event}:${data.symbol}`;
	return null;
}

class WebSocketManager {
	private socket: WebSocket | null = null;
	private subscriptions = new Map<string, Set<Handler>>();
	private retryCount = 0;
	private retryTimer: ReturnType<typeof setTimeout> | null = null;
	private isIntentionallyClosed = false;
	private connecting = false;

	private reconnect() {
		this.closeSocket();
		this.isIntentionallyClosed = false;
		this.connect();
	}

	private closeSocket() {
		const socket = this.socket;
		this.socket = null;
		if (!socket) return;

		socket.onopen = null;
		socket.onmessage = null;
		socket.onerror = null;
		socket.onclose = null;

		try {
			socket.close();
		} catch {}
	}

	private connect() {
		if (this.connecting) return;
		if (this.socket && this.socket.readyState <= WebSocket.OPEN) return;

		this.connecting = true;
		const socket = new WebSocket(config.wsUrl);
		this.socket = socket;
		this.connecting = false;

		socket.onopen = () => {
			if (this.socket !== socket) return;

			this.retryCount = 0;
			const channels = Array.from(this.subscriptions.keys());
			if (channels.length > 0) {
				this.send({ method: "SUBSCRIBE", params: channels });
			}
		};

		socket.onmessage = (event) => {
			try {
				const data: unknown = JSON.parse(event.data);
				if (!data || typeof data !== "object") return;

				const channel = messageChannel(data as Record<string, unknown>);
				if (!channel) return;

				this.subscriptions.get(channel)?.forEach((handler) => handler(data));
			} catch (err) {
				console.error("WS message parse error:", err, event.data);
			}
		};

		socket.onclose = () => {
			if (this.socket !== socket) return;

			this.socket = null;
			this.connecting = false;

			if (this.isIntentionallyClosed || this.subscriptions.size === 0) return;
			this.scheduleReconnect();
		};

		socket.onerror = () => {
			socket.close();
		};
	}

	private scheduleReconnect() {
		if (this.retryCount >= MAX_RETRIES) return;

		const delay = BACKOFF_BASE_MS * 2 ** this.retryCount;
		this.retryTimer = setTimeout(() => {
			this.retryCount++;
			this.connect();
		}, delay);
	}

	private send(msg: object) {
		if (this.socket?.readyState === WebSocket.OPEN) {
			this.socket.send(JSON.stringify(msg));
		}
	}

	subscribe(channel: string, handler: Handler): () => void {
		const known = this.subscriptions.has(channel);

		if (!known) {
			this.subscriptions.set(channel, new Set());
		}
		this.subscriptions.get(channel)!.add(handler);

		if (this.socket?.readyState === WebSocket.OPEN) {
			if (!known) this.send({ method: "SUBSCRIBE", params: [channel] });
		} else {
			this.isIntentionallyClosed = false;
			this.connect();
		}

		return () => this.unsubscribe(channel, handler);
	}

	private unsubscribe(channel: string, handler: Handler) {
		const handlers = this.subscriptions.get(channel);
		if (!handlers) return;

		handlers.delete(handler);
		if (handlers.size === 0) {
			this.subscriptions.delete(channel);
			this.send({ method: "UNSUBSCRIBE", params: [channel] });
		}
		if (this.subscriptions.size === 0) {
			this.disconnect();
		}
	}

	private disconnect() {
		if (this.retryTimer) {
			clearTimeout(this.retryTimer);
			this.retryTimer = null;
		}

		this.isIntentionallyClosed = true;
		this.connecting = false;
		this.closeSocket();
	}
}

export const wsManager = new WebSocketManager();
