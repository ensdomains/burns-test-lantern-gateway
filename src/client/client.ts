/**
 * A client for the Lantern vault: signed numbers from the gateway, quotes worked out from them,
 * and the contract calls a wallet sends.
 */
import { type Call, encodeCall } from "../shared/abi.ts";
import { type Hex, normalizeAddress } from "../shared/hex.ts";
import {
  type Report,
  type Statement,
  VerifyError,
  verifyReport,
  verifyStatement,
} from "./verify.ts";

/** Counted on both sides of the vault's share price, as the vault does. */
const VIRTUAL = 1_000_000n;

export interface ClientOptions {
  /** The gateway's base URL, or a mirror of it. */
  readonly gateway: string;
  readonly vault: Hex;
  /** USDL, the vault's asset. */
  readonly asset: Hex;
  /** IDs of the keys the gateway signs with. */
  readonly trustedKeyIds: readonly string[];
  readonly fetch?: typeof fetch;
  readonly now?: () => number;
}

export class GatewayError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export class LanternClient {
  readonly #options: ClientOptions;

  constructor(options: ClientOptions) {
    this.#options = {
      ...options,
      vault: normalizeAddress(options.vault),
      asset: normalizeAddress(options.asset),
    };
  }

  async #request(method: string, path: string, token?: string, body?: unknown): Promise<unknown> {
    const send = this.#options.fetch ?? fetch;
    const headers: Record<string, string> = {};
    if (token !== undefined) headers.authorization = `Bearer ${token}`;
    if (body !== undefined) headers["content-type"] = "application/json";
    const res = await send(new URL(path, this.#options.gateway), {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const reply: unknown = await res.json();
    if (!res.ok) {
      const error = (reply as { error?: unknown } | null)?.error;
      throw new GatewayError(res.status, typeof error === "string" ? error : res.statusText);
    }
    return reply;
  }

  #verifyOptions() {
    const { trustedKeyIds, vault, now } = this.#options;
    return { trustedKeyIds, vault, now: now?.() };
  }

  async report(): Promise<Report> {
    return verifyReport(await this.#request("GET", "/v1/report"), this.#verifyOptions());
  }

  /** A verified statement for `account` carrying `reference`, and no other. */
  async statement(account: Hex, reference = ""): Promise<Statement> {
    const asked = normalizeAddress(account);
    const path = `/v1/accounts/${asked}/statement?reference=${encodeURIComponent(reference)}`;
    const statement = verifyStatement(await this.#request("GET", path), this.#verifyOptions());
    if (statement.account.toLowerCase() !== asked.toLowerCase()) {
      throw new VerifyError("this statement is about another account");
    }
    if (statement.reference !== reference) {
      throw new VerifyError("this statement carries another reference");
    }
    return statement;
  }

  /** Shares a deposit of `assets` mints at the reported price. */
  async quoteDeposit(assets: bigint): Promise<bigint> {
    const r = await this.report();
    return (assets * (r.totalSupply + VIRTUAL)) / (r.totalAssets + VIRTUAL);
  }

  /** USDL a redemption of `shares` is owed at the reported price. */
  async quoteRedeem(shares: bigint): Promise<bigint> {
    const r = await this.report();
    return (shares * (r.totalAssets + VIRTUAL)) / (r.totalSupply + VIRTUAL);
  }

  /** Approves the vault for `assets` and deposits them. */
  depositCalls(assets: bigint): Call[] {
    const { asset, vault } = this.#options;
    return [
      {
        to: asset,
        data: encodeCall("approve(address,uint256)", [
          { type: "address", value: vault },
          { type: "uint256", value: assets },
        ]),
      },
      { to: vault, data: encodeCall("deposit(uint256)", [{ type: "uint256", value: assets }]) },
    ];
  }

  redeemCall(shares: bigint): Call {
    return {
      to: this.#options.vault,
      data: encodeCall("requestRedeem(uint256)", [{ type: "uint256", value: shares }]),
    };
  }

  claimCall(): Call {
    return { to: this.#options.vault, data: encodeCall("claim()") };
  }

  /** For partners: changes where the partner's referral rewards are paid. */
  async setPayout(token: string, partner: string, payout: Hex): Promise<void> {
    await this.#request("PUT", `/v1/partners/${encodeURIComponent(partner)}/payout`, token, {
      partner,
      payout: normalizeAddress(payout),
    });
  }

  /** For partners: records accounts the partner referred. */
  async addReferrals(token: string, partner: string, accounts: readonly Hex[]): Promise<void> {
    await this.#request("POST", `/v1/partners/${encodeURIComponent(partner)}/referrals`, token, {
      accounts,
    });
  }
}
