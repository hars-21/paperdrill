import { assetPrecision } from "../store/market";
import { toBigInt } from "../utils/convert";

export const STARTER_BALANCE_ASSET = "USD";
export const STARTER_BALANCE_AMOUNT = "10000.00";

export function starterBalanceAmount(): bigint {
	const precision = assetPrecision.get(STARTER_BALANCE_ASSET);
	if (precision == null) {
		throw new Error(`Missing precision for ${STARTER_BALANCE_ASSET}`);
	}

	return toBigInt(STARTER_BALANCE_AMOUNT, precision);
}
