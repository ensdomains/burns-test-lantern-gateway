/** Routes a request to its handler and turns the result or the error into a response. */
import { postAllocations } from "./allocations.ts";
import { authenticate } from "./auth.ts";
import type { GatewayContext } from "./context.ts";
import { type GatewayRequest, type GatewayResponse, HttpError, objectBody } from "./http.ts";
import { postMark } from "./marks.ts";
import { addReferrals, referralReceipt, setPayout, signup } from "./partners.ts";
import { getReport, getStatement } from "./reports.ts";

export type Gateway = (req: GatewayRequest) => Promise<GatewayResponse>;

interface Route {
  readonly method: string;
  readonly pattern: RegExp;
  readonly status?: number;
  readonly handle: (ctx: GatewayContext, req: GatewayRequest, params: string[]) => unknown;
}

const PART = "([^/]+)";

const ROUTES: readonly Route[] = [
  {
    method: "GET",
    pattern: /^\/v1\/report$/,
    handle: (ctx) => getReport(ctx),
  },
  {
    method: "GET",
    pattern: new RegExp(`^/v1/accounts/${PART}/statement$`),
    handle: (ctx, req, [account = ""]) => getStatement(ctx, account, req.query),
  },
  {
    method: "POST",
    pattern: /^\/v1\/desk\/marks$/,
    status: 201,
    handle: (ctx, req) => postMark(ctx, req.body),
  },
  {
    method: "POST",
    pattern: /^\/v1\/partners$/,
    status: 201,
    handle: (ctx, req) => signup(ctx, objectBody(req)),
  },
  {
    method: "PUT",
    pattern: new RegExp(`^/v1/partners/${PART}/payout$`),
    handle: (ctx, req, [partner = ""]) =>
      setPayout(ctx, authenticate(req, ctx.store), partner, objectBody(req)),
  },
  {
    method: "POST",
    pattern: new RegExp(`^/v1/partners/${PART}/referrals$`),
    handle: (ctx, req, [partner = ""]) =>
      addReferrals(ctx, authenticate(req, ctx.store), partner, objectBody(req)),
  },
  {
    method: "GET",
    pattern: new RegExp(`^/v1/partners/${PART}/referrals/${PART}/receipt$`),
    handle: (ctx, req, [partner = "", account = ""]) =>
      referralReceipt(ctx, authenticate(req, ctx.store), partner, account),
  },
  {
    method: "POST",
    pattern: /^\/v1\/allocations$/,
    handle: (ctx, req) => postAllocations(ctx, authenticate(req, ctx.store), objectBody(req)),
  },
];

function errorResponse(e: unknown): GatewayResponse {
  if (e instanceof HttpError) return { status: e.status, body: { error: e.message } };
  console.error(e);
  return { status: 500, body: { error: "internal error" } };
}

export function createGateway(ctx: GatewayContext): Gateway {
  return async (req) => {
    for (const route of ROUTES) {
      const match = route.pattern.exec(req.path);
      if (match === null) continue;
      if (route.method !== req.method)
        return { status: 405, body: { error: "method not allowed" } };
      try {
        const params = match.slice(1).map((p) => decodeURIComponent(p));
        return { status: route.status ?? 200, body: await route.handle(ctx, req, params) };
      } catch (e) {
        return errorResponse(e);
      }
    }
    return { status: 404, body: { error: "not found" } };
  };
}
