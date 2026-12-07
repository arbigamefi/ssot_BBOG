/**
 * Canonical site origin + indexing posture, env-driven.
 *
 * - `SITE_URL`: used for metadataBase, canonicals, sitemap, robots, OG URLs.
 *   Set NEXT_PUBLIC_SITE_URL per environment so preview/staging never emit
 *   production canonicals.
 * - `IS_INDEXABLE`: only the production mainnet deployment should be crawlable.
 *   Testnet / preview deployments return a site-wide noindex so they never
 *   compete with production in search results.
 */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://arbigamefi.com").replace(
  /\/$/,
  ""
);

export const IS_INDEXABLE =
  (process.env.NEXT_PUBLIC_ENV ?? "development") === "production" &&
  !/sepolia|testnet|preview|localhost|vercel\.app/i.test(SITE_URL);

/** The one support address, on the help page and in the legal texts. */
export const SUPPORT_EMAIL = "support@arbigamefi.com";

/** Official channels. The site links only these, so players can tell an impersonator apart. */
export const OFFICIAL_CHANNELS = {
  telegram: "https://t.me/arbigamefi",
  x: "https://x.com/arbi_game_fi"
} as const;

export const SEPOLIA_CASINO_URL = "https://sepolia.arbigamefi.com/casino";

/** Circle's faucet hands out the test USDC (0x036C…CF7e on Base Sepolia) the testnet release uses. */
export const TESTNET_USDC_FAUCET = "https://faucet.circle.com";

/** Coinbase's faucet hands out the Base Sepolia ETH that pays the randomness fee and gas. */
export const TESTNET_ETH_FAUCET = "https://portal.cdp.coinbase.com/products/faucet";
