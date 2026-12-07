import type { Address, PublicClient, WalletClient } from "viem";
import type { SSOTRelease } from "../release/schema";
import { createBankApi } from "./bank";
import { createContext } from "./context";
import { createGameHubApi } from "./game-hub";
import { createLiquidityVaultApi } from "./liquidity-vault";
import { createGovernanceApi, createReferralApi, createVrfHubApi } from "./registries";
import type { JournalSink } from "./tx-pipeline";
import type {
  SSOTBankAPI,
  SSOTGameHubAPI,
  SSOTGovernanceAPI,
  SSOTLiquidityVaultAPI,
  SSOTReferralAPI,
  SSOTVRFHubAPI
} from "./types";

export interface CreateSSOTSDKParams {
  release: SSOTRelease;
  publicClient: PublicClient;
  walletClient?: WalletClient;
  account?: Address;
  journal?: JournalSink;
  /** Revoke pending writes when the embedding app changes wallet or release context. */
  assertWalletContext?: () => void;
}

export interface SSOTSDK {
  release: SSOTRelease;
  /** Connected wallet address (undefined when read-only). */
  account?: Address;
  gameHub: SSOTGameHubAPI;
  bank: SSOTBankAPI;
  vault: SSOTLiquidityVaultAPI;
  vrfHub: SSOTVRFHubAPI;
  referral: SSOTReferralAPI;
  governance: SSOTGovernanceAPI;
}

/** The release's contracts as one typed client: reads always, writes with a wallet. */
export function createSSOTSDK(params: CreateSSOTSDKParams): SSOTSDK {
  const context = createContext(params);
  const bank = createBankApi(context);
  return {
    release: params.release,
    account: params.account,
    gameHub: createGameHubApi(context),
    bank,
    vault: createLiquidityVaultApi(context, bank),
    vrfHub: createVrfHubApi(context),
    referral: createReferralApi(context),
    governance: createGovernanceApi(context)
  };
}
