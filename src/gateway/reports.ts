/** Signed reports on the vault, and signed statements of one account's position in it. */
import { type Envelope, seal } from "../shared/claims.ts";
import { isAddress, normalizeAddress } from "../shared/hex.ts";
import type { GatewayContext } from "./context.ts";
import { HttpError } from "./http.ts";

/** The vault's totals, with the desk's latest mark of what it has lent out. */
export async function getReport(ctx: GatewayContext): Promise<Envelope> {
  const state = await ctx.reader.vault();
  const mark = ctx.store.mark();
  const asOf = ctx.now();
  return seal(
    {
      kind: "report",
      vault: ctx.vault,
      totalAssets: state.totalAssets.toString(),
      totalSupply: state.totalSupply.toString(),
      pendingTotal: state.pendingTotal.toString(),
      deskMark: (mark?.value ?? 0n).toString(),
      markAt: String(mark?.at ?? 0),
      asOf: String(asOf),
      expires: String(asOf + ctx.ttl),
    },
    ctx.signer,
  );
}

/**
 * An account's shares and pending redemptions, for a partner that accepts vault shares as
 * collateral. The partner's own reference for the request (a loan number, say) is signed with it,
 * so that the partner can file the statement against it.
 */
export async function getStatement(
  ctx: GatewayContext,
  account: string,
  query: URLSearchParams,
): Promise<Envelope> {
  if (!isAddress(account)) throw new HttpError(400, "not an address");
  const reference = query.get("reference") ?? "";
  if (reference.length > 128) throw new HttpError(400, "a reference is at most 128 characters");
  const position = await ctx.reader.position(account);
  const asOf = ctx.now();
  return seal(
    {
      kind: "statement",
      vault: ctx.vault,
      account: normalizeAddress(account),
      shares: position.shares.toString(),
      pending: position.pending.toString(),
      asOf: String(asOf),
      expires: String(asOf + ctx.ttl),
      reference,
    },
    ctx.signer,
  );
}
