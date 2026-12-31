import type { EngineEvent } from "../types/event";

type EventHandler<T extends EngineEvent = EngineEvent> = (event: T) => void | Promise<void>;

export function createEvent() {
	const listeners = new Map<string, EventHandler[]>();
	const anyListeners: EventHandler[] = [];

	function runHandlers(handlers: EventHandler[], event: EngineEvent) {
		for (const handler of handlers) {
			try {
				const result = handler(event);
				if (result instanceof Promise) {
					result.catch((err) => {
						console.error(`Event handler error for ${event.type}`, err);
					});
				}
			} catch (err) {
				console.error(`Event handler error for ${event.type}`, err);
			}
		}
	}

	function emit(event: EngineEvent) {
		runHandlers((listeners.get(event.type) ?? []) as EventHandler[], event);
		runHandlers(anyListeners, event);
	}

	return {
		on<T extends EngineEvent["type"]>(
			type: T,
			handler: (event: Extract<EngineEvent, { type: T }>) => void,
		) {
			const list = listeners.get(type) ?? [];
			list.push(handler as EventHandler);
			listeners.set(type, list);

			return () => {
				const index = list.indexOf(handler as EventHandler);
				if (index >= 0) list.splice(index, 1);
			};
		},
		onAny(handler: (event: EngineEvent) => void) {
			anyListeners.push(handler as EventHandler);

			return () => {
				const index = anyListeners.indexOf(handler as EventHandler);
				if (index >= 0) anyListeners.splice(index, 1);
			};
		},
		emit,
	};
}

export type EventModule = ReturnType<typeof createEvent>;
