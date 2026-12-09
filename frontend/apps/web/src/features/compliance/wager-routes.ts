/**
 * Where money goes in. The self-exclusion gate blocks the wager routes: the pages where a player can
 * place a bet. The age and terms gate opens there and on the liquidity page, where a deposit is made;
 * self-exclusion never blocks that page, so a deposit can always be withdrawn.
 *
 * Deliberately NOT gated: marketing (`/`, `/rewards`), legal (`/legal/*`), support (`/support`),
 * status (`/status`), and read-only account surfaces (`/portfolio/*`). Gating those would (a) block
 * visitors from reading the very Terms they must accept — a catch-22 — and (b) hurt SEO/conversion
 * on the public landing pages.
 */
const under = (pathname: string, root: string) =>
  pathname === root || pathname.startsWith(`${root}/`);

export const isWagerRoute = (pathname: string) => under(pathname, "/casino");
export const isLiquidityRoute = (pathname: string) => under(pathname, "/liquidity");
