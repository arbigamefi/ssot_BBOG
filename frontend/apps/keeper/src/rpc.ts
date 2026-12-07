import {
  createPublicClient,
  createWalletClient,
  defineChain,
  http,
  webSocket,
  type Chain,
  type HttpTransport,
  type PublicClient,
  type WalletClient,
  type WebSocketTransport
} from "viem";
import { privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import type { KeeperConfig } from "./types.js";

const USAGE_WINDOW_MS = 60_000;
const TRACKED_METHODS = new Set([
  "getBlock",
  "getBlockNumber",
  "getContractEvents",
  "getLogs",
  "getTransactionReceipt",
  "readContract",
  "simulateContract",
  "waitForTransactionReceipt",
  "writeContract"
]);

export type KeeperClients = {
  account: PrivateKeyAccount;
  chain: Chain;
  publicClient: PublicClient;
  rpcUsage: UsageMeter;
  walletClient: WalletClient<HttpTransport, Chain, PrivateKeyAccount>;
  wsClient?: PublicClient<WebSocketTransport>;
};

type UsageMeter = ReturnType<typeof createUsageMeter>;
type Throttle = ReturnType<typeof createThrottle>;

/** The keeper's account and RPC clients. HTTP calls are counted and, if configured, spaced out. */
export function createKeeperClients(config: KeeperConfig): KeeperClients {
  const chain = defineChain({
    id: config.chainId,
    name: `chain-${config.chainId}`,
    nativeCurrency: { name: "Native", symbol: "ETH", decimals: 18 },
    rpcUrls: {
      default: {
        http: [config.httpRpcUrl],
        webSocket: config.wsRpcUrl ? [config.wsRpcUrl] : undefined
      }
    }
  });
  const account = privateKeyToAccount(config.privateKey);
  const rpcUsage = createUsageMeter();
  const throttle =
    config.rpcMinIntervalMs > 0 ? createThrottle(config.rpcMinIntervalMs) : undefined;
  return {
    account,
    chain,
    rpcUsage,
    publicClient: instrument(
      createPublicClient({ chain, transport: http(config.httpRpcUrl) }),
      rpcUsage,
      throttle
    ),
    walletClient: instrument(
      createWalletClient({ account, chain, transport: http(config.httpRpcUrl) }),
      rpcUsage,
      throttle
    ),
    wsClient:
      config.wsRpcUrl == null
        ? undefined
        : createPublicClient({
            chain,
            // One runtime supervisor owns reconnects and subscriptions, including initial failures.
            transport: webSocket(config.wsRpcUrl, { reconnect: false })
          })
  };
}

function increment(counter: Record<string, number>, key: string) {
  counter[key] = (counter[key] ?? 0) + 1;
}

function createUsageMeter() {
  let windowStartedAt = Date.now();
  const total: Record<string, number> = {};
  const totalErrors: Record<string, number> = {};
  let lastMinute: Record<string, number> = {};
  let errorsLastMinute: Record<string, number> = {};

  const rollWindow = () => {
    const now = Date.now();
    if (now - windowStartedAt >= USAGE_WINDOW_MS) {
      windowStartedAt = now;
      lastMinute = {};
      errorsLastMinute = {};
    }
    return now;
  };

  return {
    record(method: string, failed = false) {
      rollWindow();
      increment(total, method);
      increment(lastMinute, method);
      if (!failed) return;
      increment(totalErrors, method);
      increment(errorsLastMinute, method);
    },
    snapshot() {
      const updatedAt = rollWindow();
      return {
        errorsLastMinute: { ...errorsLastMinute },
        lastMinute: { ...lastMinute },
        total: { ...total },
        totalErrors: { ...totalErrors },
        windowStartedAt: new Date(windowStartedAt).toISOString(),
        updatedAt: new Date(updatedAt).toISOString()
      };
    }
  };
}

/** Starts calls one after another, at least `minIntervalMs` apart. */
function createThrottle(minIntervalMs: number) {
  let lastStartedAt = 0;
  let tail: Promise<void> = Promise.resolve();

  return function throttle<T>(operation: () => Promise<T>): Promise<T> {
    const run = tail.then(async () => {
      const waitMs = lastStartedAt + minIntervalMs - Date.now();
      if (waitMs > 0) await new Promise((resolve) => setTimeout(resolve, waitMs));
      lastStartedAt = Date.now();
      return operation();
    });
    tail = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  };
}

function instrument<T extends object>(client: T, meter: UsageMeter, throttle?: Throttle): T {
  return new Proxy(client, {
    get(target, prop, receiver) {
      const value = Reflect.get(target, prop, receiver);
      if (typeof prop !== "string" || typeof value !== "function" || !TRACKED_METHODS.has(prop))
        return value;
      return (...args: unknown[]) => {
        const invoke = async () => {
          try {
            const result = (await value.apply(target, args)) as unknown;
            meter.record(prop);
            return result;
          } catch (error) {
            meter.record(prop, true);
            throw error;
          }
        };
        return throttle ? throttle(invoke) : invoke();
      };
    }
  });
}
