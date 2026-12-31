import { landing } from "@/assets";
import { LandingVisual } from "./landing-visual";

export default function ExchangeCoreSection() {
	return (
		<section id="engine" className="px-4 py-20 sm:px-6 lg:py-28">
			<div className="mx-auto grid max-w-7xl gap-10 lg:grid-cols-12 lg:items-center lg:gap-14">
				<div className="lg:col-span-4">
					<h2 className="text-3xl font-semibold tracking-[-0.035em] text-high-emphasis sm:text-4xl">
						A real matching engine.
					</h2>
					<p className="mt-4 text-base leading-7 text-medium-emphasis">
						Every order meets on the same price-time priority order book. Matching runs in-process
						with deterministic settlement, and balances and trades are persisted to Postgres.
					</p>
				</div>

				<div className="lg:col-span-8">
					<LandingVisual
						src={landing.exchange}
						alt="How an order flows through the PaperDrill matching engine to live market data"
						width={1672}
						height={941}
						className="aspect-video"
					/>
				</div>
			</div>
		</section>
	);
}
