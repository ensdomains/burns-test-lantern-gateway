import type { Hex } from "../shared/hex.ts";
import type { SigningKey } from "../shared/keys.ts";
import type { VaultReader } from "./reader.ts";
import type { MemoryStore } from "./store.ts";

/** Everything a request handler may use. */
export interface GatewayContext {
  readonly reader: VaultReader;
  readonly store: MemoryStore;
  /** The key the gateway signs reports, statements and receipts with. */
  readonly signer: SigningKey;
  readonly vault: Hex;
  /** The reward pool that referral rewards are allocated from. */
  readonly rewards: Hex;
  /** How long a signed report or statement stays valid, in seconds. */
  readonly ttl: number;
  /** The time in Unix seconds. */
  now(): number;
}
