import type { PublicClient } from "viem";

/** Block times in milliseconds, each block read once. */
export function createBlockClock(client: Pick<PublicClient, "getBlock">) {
  const times = new Map<bigint, Promise<number>>();
  return (blockNumber: bigint) => {
    let time = times.get(blockNumber);
    if (!time) {
      time = client.getBlock({ blockNumber }).then((block) => Number(block.timestamp) * 1000);
      times.set(blockNumber, time);
    }
    return time;
  };
}
