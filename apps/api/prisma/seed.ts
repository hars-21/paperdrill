import { PrismaClient } from "../generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) throw new Error("DATABASE_URL is required");

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: DATABASE_URL }) });

const markets = [
	{
		name: "Bitcoin",
		symbol: "BTC_USD",
		baseAsset: "BTC",
		quoteAsset: "USD",
		pricePrecision: 2,
		qtyPrecision: 4,
	},
	{
		name: "Ethereum",
		symbol: "ETH_USD",
		baseAsset: "ETH",
		quoteAsset: "USD",
		pricePrecision: 2,
		qtyPrecision: 3,
	},
	{
		name: "Solana",
		symbol: "SOL_USD",
		baseAsset: "SOL",
		quoteAsset: "USD",
		pricePrecision: 2,
		qtyPrecision: 2,
	},
];

async function seed() {
	await prisma.market.createMany({ data: markets, skipDuplicates: true });
	console.log(`Seeded ${markets.length} markets`);
}

seed()
	.catch((err) => {
		console.error("Seed failed:", err);
		process.exit(1);
	})
	.finally(async () => {
		await prisma.$disconnect();
	});
