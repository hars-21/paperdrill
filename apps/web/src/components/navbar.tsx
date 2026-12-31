import { Link, useLocation } from "react-router-dom";
import {
	ArrowRight,
	ArrowUpRight,
	BarChart3,
	ChartCandlestick,
	ChevronDown,
	Database,
	House,
	Menu,
	Moon,
	Sun,
	Wallet,
	X,
} from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { BrandLogo } from "@/components/brand-logo";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { NavigationLink } from "@/components/navigation-link";
import { Sheet, SheetClose, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/context/AuthContext";
import { useBalance } from "@/hooks/use-balance";
import { useLastTradePath } from "@/hooks/use-ux-preferences";
import { guestNavigation, getPrimaryNavigation } from "@/lib/navigation";
import { useTheme } from "@/lib/theme-provider";
import type { UserBalance } from "@/types";
import { formatPrice } from "@/utils/format";

const guestIcons = {
	home: House,
	activity: Database,
	markets: BarChart3,
};

const guestDescriptions = {
	home: "Overview and market pulse",
	activity: "Open orders, history and trades",
	markets: "Browse tradable pairs",
};

const primaryNavigationMeta = {
	trading: { description: "Open the live terminal", icon: ChartCandlestick },
	markets: { description: "Browse tradable pairs", icon: BarChart3 },
	activity: { description: "Review your orders and trades", icon: Database },
};

type BalanceSnapshot = {
	available: string | null;
	locked: string | null;
};

function getBalanceSnapshot(balances: UserBalance): BalanceSnapshot {
	const usd = balances.USD;
	return {
		available: usd?.available == null ? null : `${formatPrice(usd.available)} USD`,
		locked: usd?.locked == null ? null : `${formatPrice(usd.locked)} USD`,
	};
}

export function Navbar() {
	const { theme, toggleTheme } = useTheme();
	const { loading: authLoading } = useAuth();
	const { balances, loading: balanceLoading } = useBalance({ enabled: !authLoading });
	const lastTradePath = useLastTradePath();
	const primaryNavigation = getPrimaryNavigation(lastTradePath);
	const balance = getBalanceSnapshot(balances);

	return (
		<header className="sticky top-0 z-50 w-full border-b border-border/50 bg-background/95 backdrop-blur-md">
			<div className="mx-auto flex h-16 w-full max-w-384 items-center px-4 sm:px-6 lg:px-8">
				<BrandLogo href="/" />

				<nav
					className="ml-9 hidden h-full items-center gap-7 lg:flex xl:ml-12 xl:gap-9"
					aria-label="Primary navigation"
				>
					{primaryNavigation.map((item) => (
						<NavigationLink
							key={item.id}
							item={item}
							className="relative flex h-full items-center text-sm text-medium-emphasis outline-none transition-colors hover:text-high-emphasis focus-visible:text-high-emphasis"
							activeClassName="text-high-emphasis after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-primary after:content-['']"
						>
							{item.label}
						</NavigationLink>
					))}
				</nav>

				<div className="ml-auto flex items-center gap-2">
					<div className="hidden items-center gap-2 lg:flex">
						{authLoading ? (
							<>
								<ThemeButton theme={theme} onToggle={toggleTheme} />
								<Skeleton className="h-10 w-28 rounded-lg" />
							</>
						) : (
							<>
								<DesktopBalance balance={balance.available} loading={balanceLoading} />
								<div className="mx-1 h-6 w-px bg-border/70" aria-hidden="true" />
								<ThemeButton theme={theme} onToggle={toggleTheme} />
								<GuestMenu balance={balance} balanceLoading={balanceLoading} />
							</>
						)}
					</div>

					{!authLoading ? <MobileBalance balance={balance.available} loading={balanceLoading} /> : null}

					<MobileNavigation
						primaryNavigation={primaryNavigation}
						authLoading={authLoading}
						theme={theme}
						toggleTheme={toggleTheme}
						balance={balance}
						balanceLoading={balanceLoading}
					/>
				</div>
			</div>
		</header>
	);
}

function ThemeButton({ theme, onToggle }: { theme: "light" | "dark"; onToggle: () => void }) {
	return (
		<Button
			type="button"
			variant="ghost"
			size="icon-sm"
			className="rounded-lg text-medium-emphasis hover:text-high-emphasis"
			onClick={onToggle}
			aria-label={theme === "dark" ? "Use light theme" : "Use dark theme"}
		>
			{theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
		</Button>
	);
}

function DesktopBalance({ balance, loading }: { balance: string | null; loading: boolean }) {
	return (
		<Link
			to="/home"
			className="flex h-10 w-40 flex-col justify-center rounded-lg px-3 outline-none transition-colors hover:bg-l2 focus-visible:bg-l2"
			aria-label={balance ? `View balance: ${balance}` : "View guest balance"}
		>
			<span className="text-[11px] leading-none text-medium-emphasis">Cash balance</span>
			{loading ? (
				<Skeleton className="mt-1.5 h-3.5 w-24" />
			) : (
				<span className="mt-1 truncate text-sm font-semibold leading-none text-high-emphasis tabular-nums">
					{balance ?? "Unavailable"}
				</span>
			)}
		</Link>
	);
}

function MobileBalance({ balance, loading }: { balance: string | null; loading: boolean }) {
	return (
		<Link
			to="/home"
			className="hidden h-9 max-w-28 items-center rounded-lg px-2.5 text-xs font-semibold text-high-emphasis outline-none hover:bg-l2 focus-visible:bg-l2 min-[390px]:flex lg:hidden"
			aria-label={balance ? `View balance: ${balance}` : "View guest balance"}
		>
			{loading ? (
				<Skeleton className="h-3.5 w-20" />
			) : (
				<span className="truncate">{balance ?? "Balance"}</span>
			)}
		</Link>
	);
}

function GuestMenu({
	balance,
	balanceLoading,
}: {
	balance: BalanceSnapshot;
	balanceLoading: boolean;
}) {
	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<Button
					type="button"
					variant="ghost"
					size="sm"
					className="group h-10 gap-2 rounded-lg border border-border/60 bg-l1 px-2 hover:border-border hover:bg-l2 xl:pr-3"
					aria-label="Open guest menu"
				>
					<Avatar className="size-7">
						<AvatarFallback className="bg-l3 text-xs font-semibold text-high-emphasis dark:bg-background">
							<Wallet className="size-3.5" />
						</AvatarFallback>
					</Avatar>
					<span className="hidden text-sm font-medium text-high-emphasis xl:block">Guest</span>
					<ChevronDown className="size-3.5 text-low-emphasis transition-transform group-data-[state=open]:rotate-180" />
				</Button>
			</DropdownMenuTrigger>

			<DropdownMenuContent
				align="end"
				sideOffset={10}
				className="w-80 rounded-2xl border-border/70 bg-l1 p-2 shadow-[0_20px_60px_-28px_rgba(9,9,11,0.45)] dark:shadow-[0_20px_60px_-28px_rgba(8,8,12,0.8)]"
			>
				<div className="px-3 py-3">
					<p className="text-sm font-semibold text-high-emphasis">Guest session</p>
					<p className="mt-0.5 text-xs text-medium-emphasis">
						Your balances and orders stay in this browser.
					</p>
				</div>

				<DropdownMenuItem
					asChild
					className="flex-col items-stretch gap-0 rounded-xl p-0 focus:bg-l2"
				>
					<Link
						to="/home"
						className="flex w-full flex-col items-stretch gap-0 rounded-xl border border-border/60 bg-l2 p-3"
					>
						<div className="flex items-center justify-between gap-3">
							<span className="text-xs text-medium-emphasis">Cash balance</span>
							<ArrowUpRight className="size-3.5 text-low-emphasis" />
						</div>
						{balanceLoading ? (
							<Skeleton className="mt-2 h-5 w-32" />
						) : (
							<p className="mt-1.5 text-lg font-semibold tracking-tight text-high-emphasis tabular-nums">
								{balance.available ?? "Unavailable"}
							</p>
						)}
						<div className="mt-3 border-t border-border/50 pt-2.5 text-xs">
							<p className="text-medium-emphasis">Locked in orders</p>
							<p className="mt-1 font-medium text-high-emphasis tabular-nums">
								{balanceLoading ? "Loading" : (balance.locked ?? "Unavailable")}
							</p>
						</div>
					</Link>
				</DropdownMenuItem>

				<DropdownMenuSeparator className="my-2" />

				<DropdownMenuGroup className="space-y-0.5">
					{guestNavigation.map((item) => {
						const Icon = guestIcons[item.id];
						return (
							<DropdownMenuItem asChild key={item.id} className="rounded-lg p-0 focus:bg-l2">
								<NavigationLink
									item={item}
									className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5"
								>
									<span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-background text-medium-emphasis">
										<Icon className="size-4" />
									</span>
									<span className="min-w-0 flex-1">
										<span className="block text-sm font-medium text-high-emphasis">
											{item.label}
										</span>
										<span className="mt-0.5 block truncate text-xs text-medium-emphasis">
											{guestDescriptions[item.id]}
										</span>
									</span>
									<ArrowRight className="size-3.5 text-low-emphasis" />
								</NavigationLink>
							</DropdownMenuItem>
						);
					})}
				</DropdownMenuGroup>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

function MobileNavigation({
	primaryNavigation,
	authLoading,
	theme,
	toggleTheme,
	balance,
	balanceLoading,
}: {
	primaryNavigation: ReturnType<typeof getPrimaryNavigation>;
	authLoading: boolean;
	theme: "light" | "dark";
	toggleTheme: () => void;
	balance: BalanceSnapshot;
	balanceLoading: boolean;
}) {
	return (
		<Sheet>
			<SheetTrigger asChild>
				<Button
					type="button"
					variant="ghost"
					size="icon-lg"
					className="rounded-lg border border-border/60 bg-l1 lg:hidden"
					aria-label="Open navigation"
				>
					<Menu className="size-5" />
				</Button>
			</SheetTrigger>

			<SheetContent
				side="right"
				showCloseButton={false}
				className="h-dvh w-full max-w-none gap-0 border-l-0 bg-background p-0 data-[state=closed]:duration-200 data-[state=open]:duration-300 sm:w-104 sm:max-w-[calc(100vw-1rem)] sm:border-l"
			>
				<SheetTitle className="sr-only">Navigation</SheetTitle>

				<div className="flex h-16 shrink-0 items-center justify-between border-b border-border/50 px-4 sm:px-5">
					<SheetClose asChild>
						<BrandLogo href="/" />
					</SheetClose>
					<SheetClose asChild>
						<Button
							type="button"
							variant="ghost"
							size="icon-lg"
							className="rounded-lg border border-border/60 bg-l1"
							aria-label="Close navigation"
						>
							<X className="size-5" />
						</Button>
					</SheetClose>
				</div>

				<nav
					className="min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-5"
					aria-label="Mobile navigation"
				>
					<section aria-labelledby="explore-navigation">
						<h2 id="explore-navigation" className="mb-3 text-sm font-semibold text-high-emphasis">
							Explore
						</h2>
						<div className="grid grid-cols-2 gap-2">
							{primaryNavigation.map((item) => {
								const meta = primaryNavigationMeta[item.id];
								const Icon = meta.icon;
								return (
									<SheetClose asChild key={item.id}>
										<NavigationLink
											item={item}
											className="group flex min-h-30 flex-col rounded-xl border border-border/60 bg-l1 p-4 outline-none transition-[background-color,border-color,transform] hover:border-border hover:bg-l2 focus-visible:bg-l2 active:scale-[0.98]"
											activeClassName="border-primary/35 bg-primary/5"
										>
											<div className="flex items-start justify-between gap-3">
												<Icon className="size-5 text-primary" />
												<ArrowRight className="size-4 text-low-emphasis transition-transform group-hover:translate-x-0.5" />
											</div>
											<span className="mt-auto block text-base font-semibold text-high-emphasis">
												{item.label}
											</span>
											<span className="mt-1 block text-xs leading-5 text-medium-emphasis">
												{meta.description}
											</span>
										</NavigationLink>
									</SheetClose>
								);
							})}
						</div>
					</section>

					<section
						className="mt-7 border-t border-border/60 pt-6"
						aria-labelledby="guest-navigation"
					>
						<h2 id="guest-navigation" className="mb-3 text-sm font-semibold text-high-emphasis">
							Guest session
						</h2>

						{authLoading ? (
							<div className="rounded-2xl border border-border/60 bg-l1 p-4">
								<Skeleton className="h-4 w-28" />
								<Skeleton className="mt-5 h-16 w-full rounded-lg" />
							</div>
						) : (
							<MobileGuest balance={balance} balanceLoading={balanceLoading} />
						)}
					</section>
				</nav>

				<div className="safe-area-bottom flex shrink-0 items-center gap-2 border-t border-border/60 bg-background px-4 py-3 sm:px-5">
					<Button
						type="button"
						variant="ghost"
						onClick={toggleTheme}
						className="h-10 flex-1 justify-start rounded-lg px-3 text-medium-emphasis"
						aria-label={theme === "dark" ? "Use light theme" : "Use dark theme"}
					>
						{theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
						{theme === "dark" ? "Light theme" : "Dark theme"}
					</Button>
				</div>
			</SheetContent>
		</Sheet>
	);
}

function MobileGuest({
	balance,
	balanceLoading,
}: {
	balance: BalanceSnapshot;
	balanceLoading: boolean;
}) {
	return (
		<>
			<div className="overflow-hidden rounded-2xl border border-border/60 bg-l1">
				<div className="flex items-center gap-3 px-4 py-4">
					<Avatar className="size-10">
						<AvatarFallback className="bg-l3 text-sm font-semibold text-high-emphasis">
							<Wallet className="size-4" />
						</AvatarFallback>
					</Avatar>
					<div className="min-w-0 flex-1">
						<p className="truncate text-sm font-semibold text-high-emphasis">Guest</p>
						<p className="mt-0.5 truncate text-xs text-medium-emphasis">
							Saved in this browser
						</p>
					</div>
				</div>

				<SheetClose asChild>
					<Link
						to="/home"
						className="block border-t border-border/50 bg-l2/40 px-4 py-4 outline-none hover:bg-l2 focus-visible:bg-l2"
					>
						<div className="flex items-center justify-between gap-3">
							<span className="text-xs text-medium-emphasis">Cash balance</span>
							<ArrowRight className="size-4 text-low-emphasis" />
						</div>
						{balanceLoading ? (
							<Skeleton className="mt-2 h-6 w-40" />
						) : (
							<p className="mt-1.5 text-xl font-semibold tracking-tight text-high-emphasis tabular-nums">
								{balance.available ?? "Unavailable"}
							</p>
						)}
						<p className="mt-2 text-xs text-medium-emphasis tabular-nums">
							Locked in orders{" "}
							<span className="ml-1 text-high-emphasis">
								{balanceLoading ? "Loading" : (balance.locked ?? "Unavailable")}
							</span>
						</p>
					</Link>
				</SheetClose>
			</div>

			<div className="mt-3 overflow-hidden rounded-xl border border-border/60 bg-l1">
				{guestNavigation
					.filter((item) => item.id !== "home")
					.map((item, index) => {
						const Icon = guestIcons[item.id];
						return (
							<SheetClose asChild key={item.id}>
								<NavigationLink
									item={item}
									className={`flex min-h-16 items-center gap-3 px-3.5 py-2.5 outline-none transition-colors hover:bg-l2 focus-visible:bg-l2 ${index > 0 ? "border-t border-border/50" : ""}`}
									activeClassName="bg-primary/5"
								>
									<span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border/50 bg-background text-medium-emphasis">
										<Icon className="size-4" />
									</span>
									<span className="min-w-0 flex-1">
										<span className="block text-sm font-medium text-high-emphasis">
											{item.label}
										</span>
										<span className="mt-0.5 block truncate text-xs text-medium-emphasis">
											{guestDescriptions[item.id]}
										</span>
									</span>
									<ArrowRight className="size-4 text-low-emphasis" />
								</NavigationLink>
							</SheetClose>
						);
					})}
			</div>
		</>
	);
}

export default Navbar;
