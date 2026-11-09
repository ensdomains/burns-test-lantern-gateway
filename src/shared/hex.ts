/** Hex strings as the chain and the gateway's JSON use them. */
export type Hex = `0x${string}`;

export function toHex(bytes: Uint8Array): Hex {
  return `0x${Buffer.from(bytes).toString("hex")}`;
}

export function fromHex(value: string): Uint8Array {
  if (!/^0x([0-9a-fA-F]{2})*$/.test(value)) throw new Error(`not hex: ${value}`);
  return new Uint8Array(Buffer.from(value.slice(2), "hex"));
}

export function isAddress(value: unknown): value is Hex {
  return typeof value === "string" && /^0x[0-9a-fA-F]{40}$/.test(value);
}

/** Addresses are compared and stored in lower case. */
export function normalizeAddress(value: unknown): Hex {
  if (!isAddress(value)) throw new Error(`not an address: ${String(value)}`);
  return value.toLowerCase() as Hex;
}
