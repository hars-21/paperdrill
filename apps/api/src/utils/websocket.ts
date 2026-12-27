import type { IncomingMessage } from "http";
import WebSocket, { WebSocketServer } from "ws";
import type { EngineEvent } from "../../../../engine/src/types/event";
import { config } from "../config";
import { engine } from "../lib/engine";
import { readGuestCookie } from "../lib/guest";
import { getTicker } from "../lib/ticker";
import { deriveCandle } from "../lib/candle";
import { bigintReplacer } from "./convert";
import { formatDepth, formatOrder, formatTicker, formatTrade } from "./formatter";
import { logger } from "./logger";

const ACCOUNT_CHANNEL_PREFIX = "account:";

const activeSubscriptions = new Map<string, Set<WebSocket>>();
const ownedChannels = new WeakMap<WebSocket, Set<string>>();

export function accountChannel(userId: string) {
	return `${ACCOUNT_CHANNEL_PREFIX}${userId}`;
}

export function isPrivateChannel(channel: string) {
	return channel.startsWith(ACCOUNT_CHANNEL_PREFIX);
}

function subscribeChannel(channel: string, socket: WebSocket) {
	let sockets = activeSubscriptions.get(channel);
	if (!sockets) {
		sockets = new Set();
		activeSubscriptions.set(channel, sockets);
	}
	sockets.add(socket);
}

function unsubscribeChannel(channel: string, socket: WebSocket) {
	const sockets = activeSubscriptions.get(channel);
	if (!sockets) return;
	sockets.delete(socket);
	if (sockets.size === 0) activeSubscriptions.delete(channel);
}

function send(socket: WebSocket, payload: unknown) {
	if (socket.readyState !== WebSocket.OPEN) return;
	socket.send(JSON.stringify(payload, bigintReplacer));
}

export function broadcast(channel: string, payload: unknown) {
	for (const socket of activeSubscriptions.get(channel) ?? []) {
		send(socket, payload);
	}
}

export function broadcastEngineEvent(event: EngineEvent) {
	switch (event.type) {
		case "depth.changed": {
			const channel = `depth:${event.symbol}`;
			const formatted =
				event.side === "bids"
					? formatDepth({ bids: [event], asks: [] }, event.symbol)
					: formatDepth({ bids: [], asks: [event] }, event.symbol);
			broadcast(channel, {
				channel,
				event: "depth",
				lastUpdateId: Date.now(),
				...formatted,
			});
			break;
		}
		case "fill.created": {
			const fill = formatTrade(event.fill);
			const tradeChannel = `trade:${event.fill.symbol}`;
			broadcast(tradeChannel, {
				channel: tradeChannel,
				event: "trade",
				id: event.fill.id,
				symbol: event.fill.symbol,
				price: fill.price,
				qty: fill.qty,
				maker: event.fill.isBuyerMaker,
				timestamp: event.fill.createdAt,
			});
			broadcast(`ticker:${event.fill.symbol}`, formatTicker(getTicker(event.fill.symbol)));
			const candleChannel = `candle:${event.fill.symbol}`;
			broadcast(candleChannel, {
				channel: candleChannel,
				event: "candle",
				...deriveCandle(event.fill),
			});
			broadcast(accountChannel(event.fill.buyerId), {
				channel: accountChannel(event.fill.buyerId),
				event: "fill",
				fill,
			});
			broadcast(accountChannel(event.fill.sellerId), {
				channel: accountChannel(event.fill.sellerId),
				event: "fill",
				fill,
			});
			break;
		}
		case "order.created":
		case "order.filled":
		case "order.partially_filled":
		case "order.cancelled": {
			const channel = accountChannel(event.order.userId);
			broadcast(channel, {
				channel,
				event: event.type,
				order: formatOrder(event.order),
			});
			break;
		}
		case "balance.changed": {
			const channel = accountChannel(event.userId);
			broadcast(channel, { channel, event: event.type, ...event });
			break;
		}
	}
}

export function subscribeEngineEvents() {
	return engine.event.onAny(broadcastEngineEvent);
}

export function subscriptionHandler(server: WebSocketServer) {
	server.on("connection", (socket, request: IncomingMessage) => {
		const channels = new Set<string>();
		ownedChannels.set(socket, channels);

		const guestId = readGuestCookie(request.headers.cookie, config.guest.secret);
		if (guestId) channels.add(accountChannel(guestId));

		socket.on("message", (data) => {
			try {
				const parsed = JSON.parse(data.toString());
				const params: unknown[] = Array.isArray(parsed.params) ? parsed.params : [];
				const owned = ownedChannels.get(socket) ?? new Set<string>();

				if (parsed.method === "SUBSCRIBE") {
					for (const param of params) {
						if (typeof param !== "string") continue;

						if (isPrivateChannel(param) && !owned.has(param)) {
							send(socket, { error: "SUBSCRIPTION_FORBIDDEN", channel: param });
							continue;
						}

						subscribeChannel(param, socket);
					}
				}

				if (parsed.method === "UNSUBSCRIBE") {
					for (const param of params) {
						if (typeof param !== "string") continue;
						unsubscribeChannel(param, socket);
					}
				}
			} catch (err) {
				logger.warn("Invalid WebSocket message", { error: (err as Error).message });
				send(socket, { error: "Invalid JSON" });
			}
		});

		socket.on("close", () => {
			for (const channel of activeSubscriptions.keys()) {
				unsubscribeChannel(channel, socket);
			}
			ownedChannels.delete(socket);
		});

		socket.on("error", (err) => {
			logger.error("WebSocket connection error", err);
		});
	});
}
