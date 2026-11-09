/** API keys: `Authorization: Bearer <id>.<secret>`. */
import { type GatewayRequest, HttpError } from "./http.ts";
import type { ApiKey, MemoryStore } from "./store.ts";

export function authenticate(req: GatewayRequest, store: MemoryStore): ApiKey {
  const header = req.headers.authorization ?? "";
  const match = /^Bearer (\S+)$/.exec(header);
  const key = match?.[1] === undefined ? undefined : store.keyForToken(match[1]);
  if (key === undefined) throw new HttpError(401, "a valid API key is required");
  return key;
}

/** Only that partner's own keys may act for it. */
export function requirePartner(key: ApiKey, partner: string): void {
  if (key.role !== "partner" || key.partner !== partner) {
    throw new HttpError(403, `this key does not act for ${partner}`);
  }
}

export function requireOperator(key: ApiKey): void {
  if (key.role !== "operator") throw new HttpError(403, "only the operator may do this");
}
