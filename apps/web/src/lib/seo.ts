export const SITE = {
	name: "PaperDrill",
	tagline: "Trading Simulator",
	url: "https://paperdrill.dev",
	description:
		"PaperDrill is a trading simulator with real order books, live market data, and a price-time priority matching engine. Start instantly with a guest account.",
	shortDescription: "Trade simulated markets with a real matching engine. No sign-up, no real funds.",
	locale: "en_US",
	contact: "support@paperdrill.dev",
	securityContact: "security@paperdrill.dev",
	github: "https://github.com/hars-21/paperdrill",
} as const;

export const OG_IMAGE = `${SITE.url}/og-image.png`;

export interface PageSeo {
	title: string;
	description?: string;
	path?: string;
	noIndex?: boolean;
}

export const DEFAULT_SEO: PageSeo = {
	title: `${SITE.name} - ${SITE.tagline}`,
	description: SITE.description,
	path: "/",
};

export const ROUTE_SEO: Record<string, PageSeo> = {
	"/": {
		title: `${SITE.name} - ${SITE.tagline}`,
		description: SITE.description,
		path: "/",
	},
	"/terms": {
		title: `Terms of Service | ${SITE.name}`,
		description: "Rules and terms for using the PaperDrill trading simulator.",
		path: "/terms",
	},
	"/privacy": {
		title: `Privacy Policy | ${SITE.name}`,
		description: "How PaperDrill collects, uses, and protects your data.",
		path: "/privacy",
	},
	"/markets": {
		title: `Markets | ${SITE.name}`,
		description:
			"Explore simulated BTC/USD, ETH/USD, and SOL/USD markets with real-time charts and order books.",
		path: "/markets",
	},
	"/home": {
		title: `Home | ${SITE.name}`,
		description: "Your simulated trading dashboard and recent activity.",
		path: "/home",
		noIndex: true,
	},
	"/activity": {
		title: `Orders & Trades | ${SITE.name}`,
		description: "Review your open orders, order history, and completed trades.",
		path: "/activity",
		noIndex: true,
	},
};

export function resolvePageSeo(pathname: string): PageSeo {
	if (ROUTE_SEO[pathname]) return ROUTE_SEO[pathname];

	const tradeMatch = pathname.match(/^\/trade\/([A-Z_]+)$/);
	if (tradeMatch) {
		const symbol = tradeMatch[1]?.replaceAll("_", "/") ?? "BTC/USD";
		return {
			title: `Trade ${symbol} | ${SITE.name}`,
			description: `Trade ${symbol} with simulated funds through PaperDrill's live matching engine, order book depth, and WebSocket market data.`,
			path: pathname,
		};
	}

	return {
		title: `Page Not Found | ${SITE.name}`,
		description: SITE.description,
		path: pathname,
		noIndex: true,
	};
}

export function canonicalUrl(path = "/"): string {
	const normalized = path.startsWith("/") ? path : `/${path}`;
	return normalized === "/" ? SITE.url : `${SITE.url}${normalized}`;
}

export function jsonLdWebPage(title: string, description: string, url: string): object {
	return {
		"@context": "https://schema.org",
		"@type": "WebPage",
		"@id": `${url}#webpage`,
		url,
		name: title,
		description,
		inLanguage: "en",
		isPartOf: { "@id": `${SITE.url}/#website` },
	};
}

export function jsonLdWebSite(): object {
	return {
		"@context": "https://schema.org",
		"@type": "WebSite",
		"@id": `${SITE.url}/#website`,
		name: SITE.name,
		url: SITE.url,
		description: SITE.description,
		inLanguage: "en",
		publisher: { "@id": `${SITE.url}/#organization` },
	};
}

export function jsonLdOrganization(): object {
	return {
		"@context": "https://schema.org",
		"@type": "Organization",
		"@id": `${SITE.url}/#organization`,
		name: SITE.name,
		url: SITE.url,
		logo: {
			"@type": "ImageObject",
			url: `${SITE.url}/apple-touch-icon.png`,
			width: 180,
			height: 180,
		},
		description: SITE.description,
		sameAs: [SITE.github],
		contactPoint: {
			"@type": "ContactPoint",
			email: SITE.contact,
			contactType: "customer support",
		},
	};
}

export function jsonLdSoftwareApplication(): object {
	return {
		"@context": "https://schema.org",
		"@type": "WebApplication",
		"@id": `${SITE.url}/#application`,
		name: SITE.name,
		applicationCategory: "FinanceApplication",
		applicationSubCategory: "Trading simulator",
		operatingSystem: "Web",
		url: SITE.url,
		description: SITE.description,
		isAccessibleForFree: true,
		browserRequirements: "Requires a modern web browser with JavaScript enabled.",
		featureList: [
			"Simulated BTC/USD, ETH/USD, and SOL/USD markets",
			"Price-time priority matching engine",
			"Live order books, trades, and candles",
			"Guest trading with no sign-up",
			"REST API and WebSocket market data",
		],
		provider: { "@id": `${SITE.url}/#organization` },
		offers: {
			"@type": "Offer",
			price: "0",
			priceCurrency: "USD",
		},
	};
}
