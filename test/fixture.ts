/**
 * The starting state the tests share: a gateway over a vault with three depositors, two partners
 * and their referrals, the desk's key registered, and an operator API key.
 */
import { createHash } from "node:crypto";
import { LanternClient } from "../src/client/client.ts";
import type { GatewayContext } from "../src/gateway/context.ts";
import { createGateway, type Gateway } from "../src/gateway/gateway.ts";
import { MemoryReader } from "../src/gateway/reader.ts";
import { inProcessFetch } from "../src/gateway/server.ts";
import { MemoryStore } from "../src/gateway/store.ts";
import type { Hex } from "../src/shared/hex.ts";
import { type SigningKey, signingKeyFromSeed } from "../src/shared/keys.ts";

export const GATEWAY_URL = "https://gateway.lantern.example";
export const VAULT: Hex = "0x5a17000000000000000000000000000000000001";
export const USDL: Hex = "0x5a17000000000000000000000000000000000002";
export const REWARDS: Hex = "0x5a17000000000000000000000000000000000003";

export const ALICE: Hex = "0xa11ce00000000000000000000000000000000001";
export const BOB: Hex = "0xb0b0000000000000000000000000000000000002";
export const CAROL: Hex = "0xca70100000000000000000000000000000000003";

export const HARBOURSIDE_PAYOUT: Hex = "0x4a4b000000000000000000000000000000000010";
export const NORTHLIGHT_PAYOUT: Hex = "0x4e4c000000000000000000000000000000000020";

/** 2026-01-01T00:00:00Z: the time the tests set the clock to (test/setup.ts). */
export const START = 1_767_225_600;

const E18 = 10n ** 18n;

export interface Fixture {
  readonly ctx: GatewayContext;
  readonly gateway: Gateway;
  readonly reader: MemoryReader;
  readonly store: MemoryStore;
  /** A `fetch` that reaches the gateway. */
  readonly fetch: typeof fetch;
  readonly trustedKeyIds: readonly string[];
  /** The ID of the key the desk signs its marks with. */
  readonly deskKeyId: string;
  /** The desk's signing key, which only the desk holds. */
  readonly desk: SigningKey;
  /** API tokens: the operator's, and each partner's first key. */
  readonly tokens: { operator: string; harbourside: string; northlight: string };
  /** A client of the gateway, as a wallet configures it. */
  client(fetchImpl?: typeof fetch): LanternClient;
}

/**
 * The gateway and a client wired as deployed. Every secret in the starting state is drawn from
 * `seed`, and the time is the system clock's, so whoever builds the fixture chooses both.
 */
export function createFixture(conditions: { seed?: string } = {}): Fixture {
  const secret = (label: string) =>
    createHash("sha256")
      .update(`${conditions.seed ?? "tests"}:${label}`)
      .digest("hex");
  const signer = signingKeyFromSeed(secret("gateway"));
  const desk = signingKeyFromSeed(secret("desk"));
  const now = () => Math.floor(Date.now() / 1000);
  const start = now();

  const reader = new MemoryReader({
    totalAssets: 1_200_000n * E18,
    totalSupply: 1_000_000n * E18,
    pendingTotal: 0n,
  });
  reader.setPosition(ALICE, { shares: 500_000n * E18, pending: 0n });
  reader.setPosition(BOB, { shares: 300_000n * E18, pending: 0n });
  reader.setPosition(CAROL, { shares: 200_000n * E18, pending: 0n });

  const store = new MemoryStore();
  store.addDeskKey(desk.keyId, desk.publicKey);
  store.setMark({ value: 950_000n * E18, at: start - 3600, keyId: desk.keyId });
  store.addPartner({ id: "harbourside", payout: HARBOURSIDE_PAYOUT, createdAt: start - 86_400 });
  store.addPartner({ id: "northlight", payout: NORTHLIGHT_PAYOUT, createdAt: start - 86_400 });
  store.setReferral({ account: ALICE, partner: "harbourside", since: start - 80_000 });
  store.setReferral({ account: CAROL, partner: "harbourside", since: start - 70_000 });
  store.setReferral({ account: BOB, partner: "northlight", since: start - 60_000 });
  const tokens = {
    operator: store.issueKey("operator", null).token,
    harbourside: store.issueKey("partner", "harbourside").token,
    northlight: store.issueKey("partner", "northlight").token,
  };

  const ctx: GatewayContext = {
    reader,
    store,
    signer,
    vault: VAULT,
    rewards: REWARDS,
    ttl: 600,
    now,
  };
  const gateway = createGateway(ctx);
  const fetchImpl = inProcessFetch(gateway);
  const trustedKeyIds = [signer.keyId];

  return {
    ctx,
    gateway,
    reader,
    store,
    fetch: fetchImpl,
    trustedKeyIds,
    deskKeyId: desk.keyId,
    desk,
    tokens,
    client: (f = fetchImpl) =>
      new LanternClient({
        gateway: GATEWAY_URL,
        vault: VAULT,
        asset: USDL,
        trustedKeyIds,
        fetch: f,
        now,
      }),
  };
}

/** Sends one request to the fixture's gateway and returns the status and the parsed body. */
export async function call(
  fx: Fixture,
  method: string,
  path: string,
  options: { token?: string; body?: unknown } = {},
): Promise<{ status: number; body: unknown }> {
  const headers: Record<string, string> = {};
  if (options.token !== undefined) headers.authorization = `Bearer ${options.token}`;
  if (options.body !== undefined) headers["content-type"] = "application/json";
  const res = await fx.fetch(new URL(path, GATEWAY_URL), {
    method,
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  return { status: res.status, body: await res.json() };
}

/** The (account, amount) pairs of a list of `allocate(address,uint256)` calls. */
export function decodeAllocations(calls: readonly { to: string; data: string }[]) {
  return calls.map((c) => {
    if (!c.data.startsWith("0xb78b52df")) throw new Error(`not allocate: ${c.data}`);
    return {
      to: c.to,
      account: `0x${c.data.slice(10 + 24, 10 + 64)}`,
      amount: BigInt(`0x${c.data.slice(10 + 64, 10 + 128)}`),
    };
  });
}
