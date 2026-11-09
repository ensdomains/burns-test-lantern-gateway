/**
 * The desk values its book between the vault's on-chain reports and signs each valuation with its
 * own key. The gateway keeps the latest and shows it in its reports.
 */
import { amountClaim, encodeClaims, parseEnvelope, timeClaim } from "../shared/claims.ts";
import { verifyBytes } from "../shared/keys.ts";
import type { GatewayContext } from "./context.ts";
import { HttpError } from "./http.ts";
import type { DeskMark } from "./store.ts";

/** How far ahead of the gateway's clock a mark may be dated. */
const MAX_SKEW = 300;

export function postMark(ctx: GatewayContext, body: unknown): { value: string; at: number } {
  let envelope: ReturnType<typeof parseEnvelope>;
  try {
    envelope = parseEnvelope(body);
  } catch (e) {
    throw new HttpError(400, (e as Error).message);
  }
  const { claims, keyId, publicKey, signature } = envelope;
  if (claims.kind !== "mark" || claims.vault !== ctx.vault) {
    throw new HttpError(400, "not a mark for this vault");
  }
  if (!ctx.store.isDeskKey(keyId, publicKey)) throw new HttpError(403, "unknown signer");
  if (!verifyBytes(publicKey, encodeClaims(claims), signature)) {
    throw new HttpError(403, "bad signature");
  }

  let value: bigint;
  let at: number;
  try {
    value = amountClaim(claims, "value");
    at = timeClaim(claims, "at");
  } catch (e) {
    throw new HttpError(400, (e as Error).message);
  }
  const latest = ctx.store.mark();
  if (latest !== null && at <= latest.at) throw new HttpError(409, "a later mark is recorded");
  if (at > ctx.now() + MAX_SKEW) throw new HttpError(400, "the mark is dated in the future");

  const mark: DeskMark = { value, at, keyId };
  ctx.store.setMark(mark);
  return { value: value.toString(), at };
}
