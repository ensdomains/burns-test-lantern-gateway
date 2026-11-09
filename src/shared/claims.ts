/**
 * Signed claims: what the gateway says about the vault, and what the desk says about its book.
 * Every value is a string; amounts are decimal integers in base units, times are Unix seconds.
 */
import { type SigningKey, signBytes } from "./keys.ts";

export type Claims = Readonly<Record<string, string>>;

/** Claims with the signature over them and the key that made it. */
export interface Envelope {
  readonly claims: Claims;
  readonly keyId: string;
  readonly publicKey: string;
  readonly signature: string;
}

/**
 * The bytes a signature covers: the claims in key order, as `key=value` pairs joined by `&`, with
 * both escaped so that no value can add a pair.
 */
export function encodeClaims(claims: Claims): Uint8Array {
  const pairs = Object.keys(claims)
    .sort()
    .map((key) => `${encodeURIComponent(key)}=${encodeURIComponent(claims[key] ?? "")}`);
  return new TextEncoder().encode(pairs.join("&"));
}

export function seal(claims: Claims, key: SigningKey): Envelope {
  return {
    claims,
    keyId: key.keyId,
    publicKey: key.publicKey,
    signature: signBytes(key, encodeClaims(claims)),
  };
}

/** Checks an envelope's shape. It says nothing about who signed it. */
export function parseEnvelope(value: unknown): Envelope {
  if (typeof value !== "object" || value === null) throw new Error("not an envelope");
  const { claims, keyId, publicKey, signature } = value as Record<string, unknown>;
  if (typeof claims !== "object" || claims === null || Array.isArray(claims)) {
    throw new Error("envelope has no claims");
  }
  for (const v of Object.values(claims)) {
    if (typeof v !== "string") throw new Error("claim values are strings");
  }
  if (typeof keyId !== "string" || typeof publicKey !== "string" || typeof signature !== "string") {
    throw new Error("envelope is not signed");
  }
  return { claims: claims as Claims, keyId, publicKey, signature };
}

/** A claim that holds a whole number, as a bigint. */
export function amountClaim(claims: Claims, key: string): bigint {
  const value = claims[key];
  if (value === undefined || !/^(0|[1-9][0-9]*)$/.test(value)) {
    throw new Error(`claim ${key} is not an amount`);
  }
  return BigInt(value);
}

/** A claim that holds a time in Unix seconds. */
export function timeClaim(claims: Claims, key: string): number {
  const value = Number(amountClaim(claims, key));
  if (!Number.isSafeInteger(value)) throw new Error(`claim ${key} is not a time`);
  return value;
}
