/**
 * Checks what the gateway signed. Responses may come through caches, mirrors and proxies, so
 * nothing in a response is believed until its signature is checked against the gateway's keys.
 */
import {
  amountClaim,
  type Claims,
  type Envelope,
  encodeClaims,
  parseEnvelope,
  timeClaim,
} from "../shared/claims.ts";
import { type Hex, normalizeAddress } from "../shared/hex.ts";
import { keyIdOf, verifyBytes } from "../shared/keys.ts";

export class VerifyError extends Error {}

/** The claims of an envelope signed by one of the gateway's keys, named by ID. */
export function verifyEnvelope(value: unknown, trustedKeyIds: readonly string[]): Claims {
  let envelope: Envelope;
  try {
    envelope = parseEnvelope(value);
  } catch (e) {
    throw new VerifyError((e as Error).message);
  }
  // The gateway sends its public key with every envelope, so that a key it rotates to is accepted
  // as soon as its ID is configured, without shipping the key itself to every client. The ID is
  // the key's hash, so it is worked out from the key, never taken from the envelope.
  if (keyIdOf(envelope.publicKey) !== envelope.keyId || !trustedKeyIds.includes(envelope.keyId)) {
    throw new VerifyError(`not signed by a trusted key: ${envelope.keyId}`);
  }
  if (!verifyBytes(envelope.publicKey, encodeClaims(envelope.claims), envelope.signature)) {
    throw new VerifyError("bad signature");
  }
  return envelope.claims;
}

export interface VerifyOptions {
  readonly trustedKeyIds: readonly string[];
  readonly vault: Hex;
  /** The time in Unix seconds; defaults to the clock. */
  readonly now?: number;
}

function checkFor(claims: Claims, kind: string, options: VerifyOptions): void {
  if (claims.kind !== kind) throw new VerifyError(`expected a ${kind}, got ${claims.kind}`);
  if (claims.vault?.toLowerCase() !== options.vault.toLowerCase()) {
    throw new VerifyError(`this ${kind} is about another vault`);
  }
  const now = options.now ?? Math.floor(Date.now() / 1000);
  if (timeClaim(claims, "expires") <= now) throw new VerifyError(`this ${kind} has expired`);
}

export interface Report {
  readonly totalAssets: bigint;
  readonly totalSupply: bigint;
  readonly pendingTotal: bigint;
  readonly deskMark: bigint;
  readonly markAt: number;
  readonly asOf: number;
  readonly expires: number;
}

export function verifyReport(value: unknown, options: VerifyOptions): Report {
  const claims = verifyEnvelope(value, options.trustedKeyIds);
  checkFor(claims, "report", options);
  return {
    totalAssets: amountClaim(claims, "totalAssets"),
    totalSupply: amountClaim(claims, "totalSupply"),
    pendingTotal: amountClaim(claims, "pendingTotal"),
    deskMark: amountClaim(claims, "deskMark"),
    markAt: timeClaim(claims, "markAt"),
    asOf: timeClaim(claims, "asOf"),
    expires: timeClaim(claims, "expires"),
  };
}

export interface Statement {
  readonly account: Hex;
  readonly shares: bigint;
  readonly pending: bigint;
  readonly asOf: number;
  readonly expires: number;
  readonly reference: string;
}

/** For partners that accept statements as proof of a position. */
export function verifyStatement(value: unknown, options: VerifyOptions): Statement {
  const claims = verifyEnvelope(value, options.trustedKeyIds);
  checkFor(claims, "statement", options);
  return {
    account: normalizeAddress(claims.account),
    shares: amountClaim(claims, "shares"),
    pending: amountClaim(claims, "pending"),
    asOf: timeClaim(claims, "asOf"),
    expires: timeClaim(claims, "expires"),
    reference: claims.reference ?? "",
  };
}
