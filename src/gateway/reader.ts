/** Where the gateway reads the vault's state from. */
import { type Hex, normalizeAddress } from "../shared/hex.ts";

export interface VaultState {
  readonly totalAssets: bigint;
  readonly totalSupply: bigint;
  readonly pendingTotal: bigint;
}

export interface Position {
  readonly shares: bigint;
  /** USDL owed to the account's redemption requests, not yet claimed. */
  readonly pending: bigint;
}

export interface VaultReader {
  vault(): Promise<VaultState>;
  position(account: Hex): Promise<Position>;
}

/** A reader over fixed numbers, for local runs and tests. */
export class MemoryReader implements VaultReader {
  state: VaultState;
  readonly #positions = new Map<Hex, Position>();

  constructor(state: VaultState) {
    this.state = state;
  }

  setPosition(account: Hex, position: Position): void {
    this.#positions.set(normalizeAddress(account), position);
  }

  async vault(): Promise<VaultState> {
    return this.state;
  }

  async position(account: Hex): Promise<Position> {
    return this.#positions.get(normalizeAddress(account)) ?? { shares: 0n, pending: 0n };
  }
}
