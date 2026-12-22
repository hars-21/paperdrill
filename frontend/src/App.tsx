import "./index.css";
import { Routes, Route, Navigate } from "react-router-dom";
import { LandingPage } from "./pages/landing";
import { TradePage } from "./pages/trade";
import { MarketsPage } from "./pages/markets";
import { TermsPage } from "./pages/terms";
import { PrivacyPage } from "./pages/privacy";
import { AppLayout } from "./components/app-layout";
import { RootLayout } from "./components/root-layout";
import { HomePage } from "./pages/home";
import { ActivityPage } from "./pages/activity";
import { NotFoundPage } from "./pages/not-found";
import { RouteBehavior } from "./components/route-behavior";
import { getLastTradePath } from "./lib/ux-preferences";

function TradeRedirect() {
	return <Navigate to={getLastTradePath()} replace />;
}

export function App() {
	return (
		<>
			<RouteBehavior />
			<Routes>
				<Route element={<RootLayout />}>
					<Route index element={<LandingPage />} />
					<Route path="terms" element={<TermsPage />} />
					<Route path="privacy" element={<PrivacyPage />} />
				</Route>

				<Route element={<AppLayout />}>
					<Route path="home" element={<HomePage />} />
					<Route path="markets" element={<MarketsPage />} />
					<Route path="activity" element={<ActivityPage />} />
					<Route path="trade" element={<TradeRedirect />} />
					<Route path="trade/:symbol" element={<TradePage />} />
					<Route path="*" element={<NotFoundPage />} />
				</Route>
			</Routes>
		</>
	);
}
