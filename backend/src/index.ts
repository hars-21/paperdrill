import "./instrument";
import "dotenv";
import { config } from "./config";
import { createAppServer } from "./server";
import { logger } from "./utils/logger";
import { prisma } from "./db";
import { loadMarkets, marketStore } from "./store/market";
import { engine } from "./lib/engine";
import { subscribeEngineEvents } from "./utils/websocket";
import { flushSentry } from "./instrument";

const { httpServer, wss } = createAppServer();

async function main() {
	await loadMarkets();
	engine.market.configure([...marketStore.values()]);
	subscribeEngineEvents();

	httpServer.listen(config.app.port, () => {
		logger.info(`HTTP + WS server running on port ${config.app.port}`);
	});
}

async function gracefulShutdown(signal: string) {
	logger.info(`Received ${signal}, shutting down gracefully...`);

	const forceExit = setTimeout(() => {
		logger.error("Graceful shutdown timed out, forcing exit");
		process.exit(1);
	}, 10000);

	try {
		await new Promise<void>((resolve) => httpServer.close(() => resolve()));
	} catch (err) {
		logger.error("Error closing HTTP server", err);
	}

	try {
		wss.close();
	} catch (err) {
		logger.error("Error closing WebSocket server", err);
	}

	try {
		await prisma.$disconnect();
	} catch (err) {
		logger.error("Error disconnecting Prisma", err);
	}

	await flushSentry();

	clearTimeout(forceExit);
	logger.info("Backend shutdown complete");
	process.exit(0);
}

process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
process.on("SIGINT", () => gracefulShutdown("SIGINT"));

process.on("unhandledRejection", (reason) => {
	logger.error("Unhandled promise rejection", reason);
});

process.on("uncaughtException", (err) => {
	logger.error("Uncaught exception", err);
	gracefulShutdown("uncaughtException").then(() => process.exit(1));
});

main().catch(async (err) => {
	logger.error("Fatal startup error", err);
	await flushSentry();
	process.exit(1);
});
