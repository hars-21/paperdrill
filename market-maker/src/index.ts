import { sleep } from "bun";
import { config } from "./config";
import { consumeEvents } from "./consumer";
import {
	connectDB,
	disconnectDB,
	loadMakerSnapshot,
	resolveMarkets,
	type ResolvedMarket,
} from "./db";
import { createCommandWriter } from "./engine";
import { logger } from "./logger";
import { getAnchorScaled } from "./price";
import { connectRedis, disconnectRedis, readClient, commandClient } from "./redis";
import { runMarketCycle } from "./runner";
import { clearStaleOrders } from "./startup";
import { MakerState } from "./state";

const abortController = new AbortController();

function quoteConfig(market: ResolvedMarket) {
	return {
		...market,
		levelsPerSide: config.levelsPerSide,
		spreadBps: config.spreadBps,
		levelStepBps: config.levelStepBps,
		driftBps: config.driftBps,
		maxSkewBps: config.maxSkewBps,
		anchorJitterBps: config.anchorJitterBps,
		qtyJitterPct: config.qtyJitterPct,
		refreshAllMs: config.refreshAllMs,
		staleOrderMs: config.staleOrderMs,
		maxOrderNotional: config.maxOrderNotional,
		maxInventoryNotional: config.maxInventoryNotional,
	};
}

async function quoteOnce(
	market: ResolvedMarket,
	state: MakerState,
	writer: ReturnType<typeof createCommandWriter>,
) {
	const anchorScaled = await getAnchorScaled(market.symbol, readClient, {
		...config,
		pricePrecision: market.pricePrecision,
	});

	if (!anchorScaled) {
		logger.debug("No price anchor available", { symbol: market.symbol });
		return { cancelled: 0, created: 0 };
	}

	const result = await runMarketCycle({
		market: quoteConfig(market),
		userId: market.userId,
		anchorScaled,
		maxTopUpNotional: config.maxTopUpNotional,
		writer,
		state,
	});

	logger.debug("Quote cycle complete", { symbol: market.symbol, ...result });
	return result;
}

async function quoteLoop(
	market: ResolvedMarket,
	state: MakerState,
	writer: ReturnType<typeof createCommandWriter>,
): Promise<void> {
	while (!abortController.signal.aborted) {
		try {
			await quoteOnce(market, state, writer);
		} catch (err) {
			logger.error("Quote cycle failed", err, { symbol: market.symbol });
		}

		await sleep(config.quoteIntervalMs);
	}
}

async function main() {
	for (const signal of ["SIGINT", "SIGTERM"] as const) {
		process.once(signal, () => abortController.abort());
	}

	await connectRedis();
	await connectDB();

	const markets = await resolveMarkets();
	const ownerUserIds = new Set(markets.map((market) => market.userId));
	const state = new MakerState(ownerUserIds);
	const writer = createCommandWriter(commandClient, config);

	const snapshot = await loadMakerSnapshot(markets);
	state.restore(snapshot);
	logger.info("Restored market maker state", {
		balances: snapshot.balances.length,
		orders: snapshot.orders.length,
	});

	// Replay the retained event log after the database snapshot. Order ids are
	// absolute and balance events carry absolute values, so this converges on
	// the engine's current state even if the worker had not persisted yet.
	await readClient.set(config.eventCursorKey, "0-0");

	let resolveCaughtUp!: () => void;
	const caughtUp = new Promise<void>((resolve) => {
		resolveCaughtUp = resolve;
	});
	let consumerError: unknown;

	void consumeEvents({
		client: readClient,
		config: {
			stream: config.eventStream,
			cursorKey: config.eventCursorKey,
			blockMs: config.eventBlockMs,
			batchSize: config.eventBatchSize,
		},
		state,
		isAborted: () => abortController.signal.aborted,
		onError: (message, err) => logger.error(message, err),
		onCaughtUp: resolveCaughtUp,
	}).catch((err) => {
		consumerError = err;
		logger.error("Event consumer stopped", err);
		resolveCaughtUp();
	});

	await caughtUp;
	if (consumerError) throw consumerError;

	const cancelled = await clearStaleOrders({ markets, state, writer });
	logger.info("Cleared stale maker orders", { cancelled });

	await Promise.all(markets.map((market) => quoteOnce(market, state, writer)));

	const loops = markets.map((market) => quoteLoop(market, state, writer));
	logger.info("Market maker started", { markets: markets.map((market) => market.symbol) });
	await Promise.all(loops);

	await disconnectRedis();
	await disconnectDB();
	logger.info("Market maker stopped");
}

main().catch((err) => {
	logger.error("Market maker failed to start", err);
	process.exit(1);
});
