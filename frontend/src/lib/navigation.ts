import { getLastTradePath } from "@/lib/ux-preferences";

export type NavigationId = "home" | "activity" | "markets" | "trading" | "docs";

export type NavigationItem = {
	id: NavigationId;
	label: string;
	href: string;
	activePath?: string;
	end?: boolean;
	external?: boolean;
};

export function getPrimaryNavigation(tradePath = getLastTradePath()) {
	return [
		{ id: "trading", label: "Trade", href: tradePath, activePath: "/trade" },
		{ id: "markets", label: "Markets", href: "/markets", end: true },
		{ id: "activity", label: "Activity", href: "/activity", end: true },
	] satisfies NavigationItem[];
}

export const guestNavigation = [
	{ id: "home", label: "Home", href: "/home", end: true },
	{ id: "activity", label: "Orders & trades", href: "/activity", end: true },
	{ id: "markets", label: "Markets", href: "/markets", end: true },
] satisfies NavigationItem[];
