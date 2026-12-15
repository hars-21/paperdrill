import { prisma } from "../db";
import { engine } from "../lib/engine";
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

export async function initializeBalance(userId: string, amount: bigint) {
	engine.balances.initialize(userId, STARTER_BALANCE_ASSET, amount);
}

/** A verified Google email should satisfy PaperDrill's email verification check. */
export async function ensureGoogleUserVerified(userId: string) {
	await prisma.user.updateMany({
		where: { id: userId, emailVerified: false },
		data: { emailVerified: true },
	});
}
