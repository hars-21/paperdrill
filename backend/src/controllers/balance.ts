import type { Request, Response } from "express";
import { balanceQuerySchema } from "../schema/exchange";
import { engine } from "../lib/engine";
import { formatBalance } from "../utils/formatter";
import { sendValidationError } from "../utils/validation";

export function getBalance(req: Request, res: Response) {
	const parsedQuery = balanceQuerySchema.safeParse(req.query);

	if (!parsedQuery.success) {
		sendValidationError(res, parsedQuery.error);
		return;
	}

	const { asset } = parsedQuery.data;
	const userBalance = engine.balance.get(req.user!.id);
	const balances = asset
		? userBalance[asset] != null
			? { [asset]: userBalance[asset] }
			: {}
		: userBalance;

	res.status(200).json(formatBalance(balances));
}
