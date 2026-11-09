/**
 * The contract calls this package makes, with the ABI it encodes them against. Selectors are the
 * first four bytes of the keccak-256 of each signature, kept as constants so that the package
 * needs no hashing library.
 */
import { type Hex, normalizeAddress } from "./hex.ts";

export const VAULT_ABI = [
  {
    type: "function",
    name: "deposit",
    inputs: [{ name: "assets", type: "uint256" }],
    outputs: [{ name: "shares", type: "uint256" }],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "requestRedeem",
    inputs: [{ name: "shares", type: "uint256" }],
    outputs: [{ name: "assets", type: "uint256" }],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "claim",
    inputs: [],
    outputs: [{ name: "assets", type: "uint256" }],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "totalAssets",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "totalSupply",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "pendingTotal",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "balanceOf",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ name: "", type: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "pending",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ name: "", type: "uint256" }],
    stateMutability: "view",
  },
] as const;

export const TOKEN_ABI = [
  {
    type: "function",
    name: "approve",
    inputs: [
      { name: "spender", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [{ name: "", type: "bool" }],
    stateMutability: "nonpayable",
  },
] as const;

export const REWARDS_ABI = [
  {
    type: "function",
    name: "allocate",
    inputs: [
      { name: "account", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [],
    stateMutability: "nonpayable",
  },
] as const;

export const SELECTORS = {
  "deposit(uint256)": "0xb6b55f25",
  "requestRedeem(uint256)": "0xaa2f892d",
  "claim()": "0x4e71d92d",
  "totalAssets()": "0x01e1d114",
  "totalSupply()": "0x18160ddd",
  "pendingTotal()": "0x36a1b5a0",
  "balanceOf(address)": "0x70a08231",
  "pending(address)": "0x5eebea20",
  "approve(address,uint256)": "0x095ea7b3",
  "allocate(address,uint256)": "0xb78b52df",
} as const;

export type Signature = keyof typeof SELECTORS;

export type Arg = { type: "uint256"; value: bigint } | { type: "address"; value: string };

const MAX_UINT256 = (1n << 256n) - 1n;

function word(arg: Arg): string {
  if (arg.type === "address") return normalizeAddress(arg.value).slice(2).padStart(64, "0");
  if (arg.value < 0n || arg.value > MAX_UINT256) throw new Error("uint256 out of range");
  return arg.value.toString(16).padStart(64, "0");
}

/** Calldata for a call with static arguments only. */
export function encodeCall(signature: Signature, args: readonly Arg[] = []): Hex {
  return `${SELECTORS[signature]}${args.map(word).join("")}` as Hex;
}

/** The single uint256 an `eth_call` returns. */
export function decodeUint(data: string): bigint {
  if (!/^0x[0-9a-fA-F]{64}$/.test(data)) throw new Error("expected one uint256");
  return BigInt(data);
}

/** A contract call ready to be sent. */
export interface Call {
  readonly to: Hex;
  readonly data: Hex;
}
