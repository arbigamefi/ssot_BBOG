// The site's one navigation (docs/design/03-information-architecture.md §4).

export type SiteSection = "casino" | "liquidity" | "rewards" | "help";

export const SITE_NAV: ReadonlyArray<{ section: SiteSection; href: string }> = [
  { section: "casino", href: "/casino" },
  { section: "liquidity", href: "/liquidity" },
  { section: "rewards", href: "/rewards" },
  { section: "help", href: "/support" }
];

/** The player's own pages, reached from the wallet menu once a wallet is connected. */
export const WALLET_NAV: ReadonlyArray<{ key: "portfolio" | "bets" | "claims"; href: string }> = [
  { key: "portfolio", href: "/portfolio" },
  { key: "bets", href: "/portfolio/activity" },
  { key: "claims", href: "/portfolio/claims" }
];

function within(pathname: string, root: string) {
  return pathname === root || pathname.startsWith(`${root}/`);
}

/** The top-level section a page belongs to, so the header can mark it. */
export function getSiteSection(pathname: string): SiteSection | null {
  if (within(pathname, "/casino")) return "casino";
  if (within(pathname, "/liquidity")) return "liquidity";
  if (within(pathname, "/rewards")) return "rewards";
  if (within(pathname, "/support")) return "help";
  return null;
}
