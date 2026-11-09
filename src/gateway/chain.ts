/** Reads the vault from a JSON-RPC node with `eth_call`. */
import { type Arg, decodeUint, encodeCall, type Signature } from "../shared/abi.ts";
import type { Hex } from "../shared/hex.ts";
import type { Position, VaultReader, VaultState } from "./reader.ts";

export interface RpcReaderOptions {
  readonly url: string;
  readonly vault: Hex;
  readonly fetch?: typeof fetch;
}

export class RpcReader implements VaultReader {
  readonly #options: RpcReaderOptions;
  #id = 0;

  constructor(options: RpcReaderOptions) {
    this.#options = options;
  }

  async #call(signature: Signature, args: readonly Arg[] = []): Promise<bigint> {
    const send = this.#options.fetch ?? fetch;
    const res = await send(this.#options.url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: ++this.#id,
        method: "eth_call",
        params: [{ to: this.#options.vault, data: encodeCall(signature, args) }, "latest"],
      }),
    });
    const reply = (await res.json()) as { result?: string; error?: { message?: string } };
    if (typeof reply.result !== "string") {
      throw new Error(`eth_call ${signature} failed: ${reply.error?.message ?? res.status}`);
    }
    return decodeUint(reply.result);
  }

  async vault(): Promise<VaultState> {
    const [totalAssets, totalSupply, pendingTotal] = await Promise.all([
      this.#call("totalAssets()"),
      this.#call("totalSupply()"),
      this.#call("pendingTotal()"),
    ]);
    return { totalAssets, totalSupply, pendingTotal };
  }

  async position(account: Hex): Promise<Position> {
    const arg: Arg = { type: "address", value: account };
    const [shares, pending] = await Promise.all([
      this.#call("balanceOf(address)", [arg]),
      this.#call("pending(address)", [arg]),
    ]);
    return { shares, pending };
  }
}
