/**
 * Referral rewards. The operator funds a budget of USDL in the reward pool and splits it between
 * partners by the vault shares their referred accounts hold, as calls to the pool's `allocate`
 * that the operator signs and sends.
 */
import { type Call, encodeCall } from "../shared/abi.ts";
import { requireOperator } from "./auth.ts";
import type { GatewayContext } from "./context.ts";
import { HttpError } from "./http.ts";
import type { ApiKey, Partner } from "./store.ts";

export async function buildAllocations(ctx: GatewayContext, budget: bigint): Promise<Call[]> {
  const weights: { partner: Partner; weight: bigint }[] = [];
  let total = 0n;
  for (const partner of ctx.store.partners()) {
    let weight = 0n;
    for (const referral of ctx.store.referralsOf(partner.id)) {
      weight += (await ctx.reader.position(referral.account)).shares;
    }
    if (weight === 0n) continue;
    weights.push({ partner, weight });
    total += weight;
  }
  if (total === 0n) return [];
  return weights.map(({ partner, weight }) => ({
    to: ctx.rewards,
    data: encodeCall("allocate(address,uint256)", [
      { type: "address", value: partner.payout },
      { type: "uint256", value: (budget * weight) / total },
    ]),
  }));
}

export async function postAllocations(
  ctx: GatewayContext,
  key: ApiKey,
  body: Record<string, unknown>,
): Promise<{ calls: Call[] }> {
  requireOperator(key);
  const { budget } = body;
  if (typeof budget !== "string" || !/^[1-9][0-9]{0,40}$/.test(budget)) {
    throw new HttpError(400, "budget is a whole number of base units, as a string");
  }
  return { calls: await buildAllocations(ctx, BigInt(budget)) };
}
