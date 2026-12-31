import { SQL } from "bun";

const PORT = "8002";
const DATABASE = "paperdrill_bench";
const API_DIR = `${import.meta.dir}/../../apps/api`;

export const API_URL = `http://localhost:${PORT}`;
export const WS_URL = `ws://localhost:${PORT}`;

/** Start the real API on a fresh "paperdrill_bench" database, separate from development data. */
export async function startServer() {
	if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");
	const databaseUrl = new URL(process.env.DATABASE_URL);
	databaseUrl.pathname = `/${DATABASE}`;

	const env = {
		...process.env,
		NODE_ENV: "test",
		PORT,
		DATABASE_URL: databaseUrl.toString(),
		CORS_ORIGIN: "http://localhost:3000",
		GUEST_SECRET: "benchmarks-only-secret",
		RATE_LIMIT_ENABLED: "false",
		LOG_LEVEL: "info",
		SENTRY_DSN: "",
	};

	async function run(...cmd: string[]) {
		const child = Bun.spawn(cmd, { cwd: API_DIR, env, stdout: "ignore", stderr: "inherit" });
		if ((await child.exited) !== 0) throw new Error(`Command failed: ${cmd.join(" ")}`);
	}

	const sql = new SQL(process.env.DATABASE_URL);
	await sql.unsafe(`DROP DATABASE IF EXISTS ${DATABASE} WITH (FORCE)`);
	await sql.close();
	await run("bun", "prisma", "migrate", "deploy");
	await run("bun", "prisma/seed.ts");

	const server = Bun.spawn(["bun", "src/index.ts"], {
		cwd: API_DIR,
		env,
		stdout: "ignore",
		stderr: "inherit",
	});

	async function stop() {
		server.kill("SIGTERM");
		await server.exited;
	}

	const deadline = Date.now() + 15_000;
	while (Date.now() < deadline) {
		if (server.exitCode !== null) throw new Error("API exited during startup");
		const healthy = await fetch(`${API_URL}/health`).then(
			(res) => res.ok,
			() => false,
		);
		if (healthy) return stop;
		await Bun.sleep(50);
	}

	await stop();
	throw new Error("API did not start in time");
}
