/**
 * Partners are wallets and apps that bring depositors to the vault. Each records the accounts it
 * referred, and the operator pays referral rewards to each partner's payout address.
 */
import { type Envelope, seal } from "../shared/claims.ts";
import { type Hex, isAddress, normalizeAddress } from "../shared/hex.ts";
import { requirePartner } from "./auth.ts";
import type { GatewayContext } from "./context.ts";
import { HttpError } from "./http.ts";
import type { ApiKey, Partner } from "./store.ts";

const NAME = /^[a-z0-9][a-z0-9-]{2,31}$/;

/** Anyone may sign up as a partner. The answer holds the partner's first API key. */
export function signup(
  ctx: GatewayContext,
  body: Record<string, unknown>,
): { partner: Partner; token: string } {
  const { name, payout } = body;
  if (typeof name !== "string" || !NAME.test(name)) {
    throw new HttpError(400, "invalid partner name");
  }
  if (!isAddress(payout)) throw new HttpError(400, "payout is not an address");
  if (ctx.store.partner(name) !== undefined) throw new HttpError(409, "that name is taken");
  const partner: Partner = { id: name, payout: normalizeAddress(payout), createdAt: ctx.now() };
  ctx.store.addPartner(partner);
  const { token } = ctx.store.issueKey("partner", partner.id);
  return { partner, token };
}

/** Changes where a partner's rewards are paid. */
export function setPayout(
  ctx: GatewayContext,
  key: ApiKey,
  partnerId: string,
  body: Record<string, unknown>,
): Partner {
  const { partner, payout } = body;
  if (typeof partner !== "string" || !isAddress(payout)) {
    throw new HttpError(400, "expected { partner, payout }");
  }
  requirePartner(key, partnerId);
  if (partner !== partnerId) throw new HttpError(400, "the body names another partner");
  if (ctx.store.partner(partnerId) === undefined) {
    throw new HttpError(404, `no partner ${partnerId}`);
  }
  ctx.store.setPayout(partnerId, normalizeAddress(payout));
  return ctx.store.partner(partnerId) as Partner;
}

/**
 * Records accounts a partner referred. An account stays with the first partner to record it; the
 * operator settles disputes, and may move an account to another partner with `reassign`.
 */
export function addReferrals(
  ctx: GatewayContext,
  key: ApiKey,
  partnerId: string,
  body: Record<string, unknown>,
): { added: Hex[]; kept: Hex[] } {
  const { accounts, reassign } = body;
  if (!Array.isArray(accounts) || accounts.length === 0 || accounts.length > 100) {
    throw new HttpError(400, "accounts is a list of 1 to 100 addresses");
  }
  if (!accounts.every(isAddress)) throw new HttpError(400, "accounts is a list of addresses");
  if (key.role !== "operator") requirePartner(key, partnerId);
  if (reassign === true && key.role !== "operator") {
    throw new HttpError(403, "only the operator reassigns referrals");
  }
  if (ctx.store.partner(partnerId) === undefined) {
    throw new HttpError(404, `no partner ${partnerId}`);
  }

  const added: Hex[] = [];
  const kept: Hex[] = [];
  for (const raw of accounts) {
    const account = normalizeAddress(raw);
    const existing = ctx.store.referral(account);
    if (existing !== undefined && (existing.partner === partnerId || reassign !== true)) {
      kept.push(account);
      continue;
    }
    ctx.store.setReferral({ account, partner: partnerId, since: ctx.now() });
    added.push(account);
  }
  return { added, kept };
}

/** A signed receipt a partner can show to prove that it referred an account, and since when. */
export function referralReceipt(
  ctx: GatewayContext,
  key: ApiKey,
  partnerId: string,
  account: string,
): Envelope {
  requirePartner(key, partnerId);
  if (!isAddress(account)) throw new HttpError(400, "not an address");
  const referral = ctx.store.referral(normalizeAddress(account));
  if (referral === undefined || referral.partner !== partnerId) {
    throw new HttpError(404, "no such referral");
  }
  return seal(
    {
      kind: "referral",
      vault: ctx.vault,
      partner: referral.partner,
      referred: referral.account,
      since: String(referral.since),
    },
    ctx.signer,
  );
}
