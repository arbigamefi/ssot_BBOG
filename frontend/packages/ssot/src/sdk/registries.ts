import { getAddress, type Address } from "viem";
import { getContractAbis } from "../abis/index.mjs";
import { notSent, type SdkContext } from "./context";
import type { SSOTGovernanceAPI, SSOTReferralAPI, SSOTVRFHubAPI } from "./types";

const { GameHubAbi, PoolRegistryAbi, ReferralRegistryAbi, VRFHubAbi } = getContractAbis();

export function createVrfHubApi({ contracts, read, write }: SdkContext): SSOTVRFHubAPI {
  const hub = { address: contracts.vrfHub, abi: VRFHubAbi };
  return {
    getRefundCredit: (user) =>
      read<bigint>({ ...hub, functionName: "refundCreditOf", args: [user] }),
    claimRefundCredit: () =>
      write({ ...hub, action: "CLAIM_VRF_REFUND", functionName: "claimRefund", args: [] })
  };
}

export function createReferralApi({ contracts, read, wallet, write }: SdkContext): SSOTReferralAPI {
  const registry = { address: contracts.referralRegistry, abi: ReferralRegistryAbi };
  const hub = { address: contracts.gameHub, abi: GameHubAbi };
  return {
    // ReferralRegistry.bind requires msg.sender == player and emits ReferrerBound (ADR-0037 §10).
    async bind(referrer) {
      const signer = wallet();
      if ("error" in signer) return notSent(signer.error);
      return write({
        ...registry,
        action: "BIND_REFERRER",
        functionName: "bind",
        args: [signer.account, referrer]
      });
    },
    referrerOf: (player) =>
      read<Address>({ ...registry, functionName: "referrerOf", args: [player] }),
    async getRates() {
      const id = await read<number>({ ...hub, functionName: "activeReferralConfigId" });
      const [playerBps, referrerBps, secondReferrerBps, holdbackBps] = await read<
        readonly [number, number, number, number]
      >({ ...hub, functionName: "getReferralConfig", args: [id] });
      return { playerBps, referrerBps, secondReferrerBps, holdbackBps };
    }
  };
}

export function createGovernanceApi({ block, contracts, read }: SdkContext): SSOTGovernanceAPI {
  return {
    async getTimelock(opts) {
      const blockNumber = await block(opts);
      const reported = await Promise.all([
        read<Address>({
          address: contracts.poolRegistry,
          abi: PoolRegistryAbi,
          functionName: "governance",
          blockNumber
        }),
        read<Address>({
          address: contracts.gameHub,
          abi: GameHubAbi,
          functionName: "governance",
          blockNumber
        })
      ]);
      if (reported.some((governor) => getAddress(governor) !== contracts.governanceTimelock))
        throw new Error("PoolRegistry or GameHub is not governed by the release timelock.");
      return contracts.governanceTimelock;
    }
  };
}
