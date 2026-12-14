export type EngineCommandType =
	| "create_order"
	| "get_depth"
	| "get_user_balance"
	| "get_all_balances"
	| "get_open_orders"
	| "get_trades"
	| "cancel_order"
	| "apply_credit"
	| "create_deposit"
	| "initialize_balance";

export interface EngineCommand {
	type: EngineCommandType;
	payload: Record<string, unknown>;
}
