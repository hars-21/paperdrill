import type { StreamBalanceEvent } from "./types";

/**
 * BalanceHistory is a user-facing ledger, so it should only contain changes
 * users actually care about.
 *
 * - Service accounts (the market maker) churn orders and fills continuously and
 *   nobody reads their history, so never persist it.
 * - Reservations (order.locked / order.released) only move funds between
 *   available and locked; the total balance is unchanged, so they are internal
 *   noise rather than real balance changes.
 */
export function shouldRecordBalanceHistory(
	event: StreamBalanceEvent,
	isServiceAccount: boolean,
) {
	if (isServiceAccount) return false;
	return BigInt(event.deltaAvailable) + BigInt(event.deltaLocked) !== 0n;
}
