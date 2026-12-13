import { expect, test } from "bun:test";
import { shouldRecordBalanceHistory } from "../src/balanceHistory";
import type { StreamBalanceEvent } from "../src/types";

function balanceEvent(overrides: Partial<StreamBalanceEvent> = {}): StreamBalanceEvent {
	return {
		type: "balance.changed",
		userId: "user-1",
		asset: "USD",
		available: "0",
		locked: "0",
		deltaAvailable: "0",
		deltaLocked: "0",
		reason: "credited",
		referenceId: null,
		symbol: null,
		occurredAt: 1_000,
		...overrides,
	};
}

test("records real balance changes", () => {
	expect(
		shouldRecordBalanceHistory(balanceEvent({ deltaAvailable: "10000" }), false),
	).toBe(true);
	expect(
		shouldRecordBalanceHistory(
			balanceEvent({
				reason: "fill.settled",
				deltaAvailable: "0",
				deltaLocked: "-5000",
			}),
			false,
		),
	).toBe(true);
});

test("never records history for service accounts", () => {
	expect(
		shouldRecordBalanceHistory(balanceEvent({ deltaAvailable: "10000" }), true),
	).toBe(false);
});

test("skips reservation-only moves that leave the total unchanged", () => {
	expect(
		shouldRecordBalanceHistory(
			balanceEvent({ reason: "order.locked", deltaAvailable: "-100", deltaLocked: "100" }),
			false,
		),
	).toBe(false);
	expect(
		shouldRecordBalanceHistory(
			balanceEvent({ reason: "order.released", deltaAvailable: "100", deltaLocked: "-100" }),
			false,
		),
	).toBe(false);
});
