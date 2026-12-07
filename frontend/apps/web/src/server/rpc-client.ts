import { createPublicClient, http, type PublicClient } from "viem";

import { resolveServerRpcUrl } from "./rpc";

/** A client of the chain's server RPC. Throws when none is configured. */
export function createServerPublicClient(chainId: number): PublicClient {
  const rpcUrl = resolveServerRpcUrl(chainId);
  if (!rpcUrl) throw new Error(`No RPC URL configured for chainId=${chainId}.`);
  return createPublicClient({
    chain: {
      id: chainId,
      name: `chain-${chainId}`,
      nativeCurrency: { name: "Native", symbol: "ETH", decimals: 18 },
      rpcUrls: { default: { http: [rpcUrl] } }
    },
    transport: http(rpcUrl)
  });
}
