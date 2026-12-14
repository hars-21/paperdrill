import { onAnyEvent } from "./eventBus";
import type { EngineEvent } from "../types/event";

const recorded: EngineEvent[] = [];

onAnyEvent((event) => {
	if (event.type === "depth.changed") return;
	recorded.push(event);
});

export function getEvents(): readonly EngineEvent[] {
	return recorded;
}

export function drainEvents(): EngineEvent[] {
	return recorded.splice(0, recorded.length);
}

export function clearEvents() {
	recorded.length = 0;
}
