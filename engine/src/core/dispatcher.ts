import type { EngineCommand, EngineCommandType } from "../types/request";
import { createOrderHandler } from "../handlers/createOrder";
import { cancelOrderHandler } from "../handlers/cancelOrder";
import { getDepthHandler } from "../handlers/getDepth";
import { getUserBalanceHandler } from "../handlers/getUserBalance";
import { getOpenOrdersHandler } from "../handlers/getOpenOrders";
import { getTradesHandler } from "../handlers/getTrades";
import { createDepositHandler } from "../handlers/createDeposit";
import { initializeBalanceHandler } from "../handlers/initializeBalance";
import { getAllBalancesHandler } from "../handlers/getAllBalances";
import { applyCreditHandler } from "../handlers/applyCredit";
import { clearEvents, drainEvents } from "./eventLog";
import type { EngineEvent } from "../types/event";

type EngineHandler = (payload: Record<string, unknown>) => Promise<unknown>;

const handlers: Record<EngineCommandType, EngineHandler> = {
	create_order: createOrderHandler,
	cancel_order: cancelOrderHandler,
	get_depth: getDepthHandler,
	get_user_balance: getUserBalanceHandler,
	get_all_balances: getAllBalancesHandler,
	get_open_orders: getOpenOrdersHandler,
	get_trades: getTradesHandler,
	apply_credit: applyCreditHandler,
	create_deposit: createDepositHandler,
	initialize_balance: initializeBalanceHandler,
};

export async function dispatch(
	request: EngineCommand,
): Promise<{ result: unknown; events: EngineEvent[] }> {
	const handler = handlers[request.type];

	if (!handler) {
		throw new Error(`Unsupported engine command: ${request.type}`);
	}

	clearEvents();
	try {
		const result = await handler(request.payload);
		return { result, events: drainEvents() };
	} catch (error) {
		clearEvents();
		throw error;
	}
}
