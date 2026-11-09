/**
 * Ed25519 keys for the gateway's signatures and the desk's marks. Public keys travel as the 32 raw
 * bytes in hex; a key's ID is the first 8 bytes of the SHA-256 of those bytes.
 */
import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  type KeyObject,
  sign,
  verify,
} from "node:crypto";

const SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");
const PKCS8_PREFIX = Buffer.from("302e020100300506032b657004220420", "hex");

export interface SigningKey {
  readonly keyId: string;
  /** Raw public key, hex without a prefix. */
  readonly publicKey: string;
  readonly privateKey: KeyObject;
}

export function keyIdOf(publicKey: string): string {
  const raw = Buffer.from(publicKey, "hex");
  return `k_${createHash("sha256").update(raw).digest("hex").slice(0, 16)}`;
}

function fromPrivate(privateKey: KeyObject): SigningKey {
  const spki = createPublicKey(privateKey).export({ format: "der", type: "spki" });
  const publicKey = spki.subarray(SPKI_PREFIX.length).toString("hex");
  return { keyId: keyIdOf(publicKey), publicKey, privateKey };
}

export function generateSigningKey(): SigningKey {
  return fromPrivate(generateKeyPairSync("ed25519").privateKey);
}

/** A key from its 32-byte seed in hex, as the gateway's configuration holds it. */
export function signingKeyFromSeed(seed: string): SigningKey {
  if (!/^[0-9a-f]{64}$/.test(seed)) throw new Error("a seed is 32 bytes of lower-case hex");
  const der = Buffer.concat([PKCS8_PREFIX, Buffer.from(seed, "hex")]);
  return fromPrivate(createPrivateKey({ key: der, format: "der", type: "pkcs8" }));
}

export function signBytes(key: SigningKey, data: Uint8Array): string {
  return sign(null, data, key.privateKey).toString("hex");
}

export function verifyBytes(publicKey: string, data: Uint8Array, signature: string): boolean {
  if (!/^[0-9a-f]{64}$/.test(publicKey) || !/^[0-9a-f]{128}$/.test(signature)) return false;
  const key = createPublicKey({
    key: Buffer.concat([SPKI_PREFIX, Buffer.from(publicKey, "hex")]),
    format: "der",
    type: "spki",
  });
  return verify(null, data, key, Buffer.from(signature, "hex"));
}
