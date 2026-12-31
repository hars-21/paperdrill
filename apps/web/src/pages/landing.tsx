import Hero from "@/components/landing/hero";
import TradingModesSection from "@/components/landing/trading-modes";
import MarketDataSection from "@/components/landing/market-data-section";
import ExchangeCoreSection from "@/components/landing/exchange-core";
import CtaSection from "@/components/landing/cta-section";

export function LandingPage() {
	return (
		<div className="bg-background">
			<Hero />
			<TradingModesSection />
			<MarketDataSection />
			<ExchangeCoreSection />
			<CtaSection />
		</div>
	);
}
