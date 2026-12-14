import type { EngineEvent } from "../types/event";

type EventHandler = (event: EngineEvent) => void | Promise<void>;

export function createEvents() {
	const listeners = new Map<string, EventHandler[]>();
	const anyListeners: EventHandler[] = [];
	const recorded: EngineEvent[] = [];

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
		if (event.type !== "depth.changed") recorded.push(event);
		runHandlers(listeners.get(event.type) ?? [], event);
		runHandlers(anyListeners, event);
	}

	return {
		on(type: EngineEvent["type"], handler: EventHandler) {
			const list = listeners.get(type) ?? [];
			list.push(handler);
			listeners.set(type, list);

			return () => {
				const index = list.indexOf(handler);
				if (index >= 0) list.splice(index, 1);
			};
		},
		onAny(handler: EventHandler) {
			anyListeners.push(handler);

			return () => {
				const index = anyListeners.indexOf(handler);
				if (index >= 0) anyListeners.splice(index, 1);
			};
		},
		emit,
		list(): readonly EngineEvent[] {
			return recorded;
		},
		drainEvents(): EngineEvent[] {
			return recorded.splice(0, recorded.length);
		},
		clearEvents() {
			recorded.length = 0;
		},
	};
}

export type EventsModule = ReturnType<typeof createEvents>;
