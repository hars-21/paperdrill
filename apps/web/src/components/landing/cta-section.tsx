import { Link } from "react-router-dom";
import { Button } from "../ui/button";

export function CtaSection() {
	return (
		<section className="px-4 py-20 sm:px-6 lg:py-28">
			<div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-8 rounded-2xl border border-border/60 bg-l2 px-6 py-10 sm:px-10 sm:py-12 lg:flex-row lg:items-center lg:px-14">
				<div>
					<h2 className="max-w-2xl text-3xl font-semibold tracking-[-0.035em] text-high-emphasis sm:text-4xl">
						Start with simulated funds.
					</h2>
					<p className="mt-3 text-base text-medium-emphasis">
						No sign-up and no real money. A guest account is created automatically when you open the
						app.
					</p>
				</div>
				<div className="shrink-0">
					<Button asChild size="lg" className="h-11 rounded-lg px-6">
						<Link to="/markets">Start trading</Link>
					</Button>
				</div>
			</div>
		</section>
	);
}

export default CtaSection;
