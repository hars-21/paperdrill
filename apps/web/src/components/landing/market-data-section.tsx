import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { LandingVisual } from "./landing-visual";
import { landing } from "@/assets";

export default function MarketDataSection() {
	return (
		<section className="px-4 py-20 sm:px-6 lg:py-28">
			<div className="mx-auto max-w-7xl">
				<div className="max-w-xl">
					<h2 className="text-3xl font-semibold tracking-[-0.035em] text-high-emphasis sm:text-4xl">
						Watch the book move.
					</h2>
					<p className="mt-4 text-base leading-7 text-medium-emphasis">
						Order book depth, recent trades, tickers and candles update live as orders match.
					</p>
				</div>

				<LandingVisual
					src={landing.arena}
					alt="PaperDrill live market activity with order book and trades"
					width={1586}
					height={992}
					className="mt-10 aspect-video"
				/>

				<div className="mt-6 flex justify-start">
					<Button asChild variant="outline" className="rounded-lg">
						<Link to="/markets">Explore markets</Link>
					</Button>
				</div>
			</div>
		</section>
	);
}
