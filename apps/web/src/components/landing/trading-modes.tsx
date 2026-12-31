import { landing } from "@/assets";
import { LandingVisual } from "./landing-visual";

export default function TradingModesSection() {
	return (
		<section className="px-4 py-20 sm:px-6 lg:py-28">
			<div className="mx-auto max-w-7xl">
				<div className="max-w-xl">
					<h2 className="text-3xl font-semibold tracking-[-0.035em] text-high-emphasis sm:text-4xl">
						Simple interface, real engine.
					</h2>
					<p className="mt-4 text-base leading-7 text-medium-emphasis">
						Every order runs through the same matching engine - from your first click in the browser
						to automated requests over REST and WebSocket.
					</p>
				</div>

				<div className="mt-10 grid gap-8 md:grid-cols-12 md:items-start lg:gap-12">
					<figure className="md:col-span-8">
						<LandingVisual
							src={landing.trading}
							alt="PaperDrill browser trading interface with chart, order book, and order controls"
							width={2940}
							height={1846}
							className="aspect-8/5"
						/>
						<figcaption className="mt-5 max-w-lg">
							<h3 className="text-lg font-medium text-high-emphasis">Trade in the browser</h3>
							<p className="mt-2 text-sm leading-6 text-medium-emphasis">
								Charts, order book, balances, and order entry stay together in one screen.
							</p>
						</figcaption>
					</figure>

					<figure className="md:col-span-4 md:pt-20">
						<LandingVisual
							src={landing.apiTrading}
							alt="PaperDrill REST and WebSocket market data interface"
							width={1292}
							height={1668}
							className="aspect-5/6"
						/>
						<figcaption className="mt-5">
							<h3 className="text-lg font-medium text-high-emphasis">Use the API</h3>
							<p className="mt-2 text-sm leading-6 text-medium-emphasis">
								REST endpoints and WebSocket feeds expose the same markets and order book.
							</p>
						</figcaption>
					</figure>
				</div>
			</div>
		</section>
	);
}
