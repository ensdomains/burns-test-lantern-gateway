/**
 * What the gateway keeps between requests: partners and their API keys, which partner referred
 * which vault account, the desk's signing keys and its latest mark. Held in memory; a deployment
 * that restarts reloads it from a snapshot.
 */
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { Hex } from "../shared/hex.ts";

export interface Partner {
  /** The partner's name, which is also its ID in paths. */
  readonly id: string;
  /** Where the partner's referral rewards are paid. */
  readonly payout: Hex;
  readonly createdAt: number;
}

export type Role = "partner" | "operator";

export interface ApiKey {
  readonly id: string;
  readonly role: Role;
  /** The partner the key acts for; null for the operator's keys. */
  readonly partner: string | null;
}

export interface Referral {
  readonly account: Hex;
  readonly partner: string;
  readonly since: number;
}

/** The desk's latest valuation of the USDL it has lent out. */
export interface DeskMark {
  readonly value: bigint;
  readonly at: number;
  readonly keyId: string;
}

interface StoredKey extends ApiKey {
  readonly secretHash: Buffer;
}

function hashSecret(secret: string): Buffer {
  return createHash("sha256").update(secret).digest();
}

export class MemoryStore {
  readonly #partners = new Map<string, Partner>();
  readonly #keys = new Map<string, StoredKey>();
  readonly #referrals = new Map<Hex, Referral>();
  readonly #deskKeys = new Map<string, string>();
  #mark: DeskMark | null = null;

  partner(id: string): Partner | undefined {
    return this.#partners.get(id);
  }

  partners(): Partner[] {
    return [...this.#partners.values()];
  }

  addPartner(partner: Partner): void {
    if (this.#partners.has(partner.id)) throw new Error(`partner ${partner.id} exists`);
    this.#partners.set(partner.id, partner);
  }

  setPayout(id: string, payout: Hex): void {
    const partner = this.#partners.get(id);
    if (partner === undefined) throw new Error(`no partner ${id}`);
    this.#partners.set(id, { ...partner, payout });
  }

  /** Issues a key and returns the token its holder sends: `<id>.<secret>`. */
  issueKey(role: Role, partner: string | null): { key: ApiKey; token: string } {
    const id = `ak_${randomBytes(8).toString("hex")}`;
    const secret = randomBytes(24).toString("base64url");
    const key: StoredKey = { id, role, partner, secretHash: hashSecret(secret) };
    this.#keys.set(id, key);
    return { key: { id, role, partner }, token: `${id}.${secret}` };
  }

  /** The key a token belongs to, if its secret matches. */
  keyForToken(token: string): ApiKey | undefined {
    const dot = token.indexOf(".");
    if (dot < 0) return undefined;
    const stored = this.#keys.get(token.slice(0, dot));
    if (stored === undefined) return undefined;
    if (!timingSafeEqual(stored.secretHash, hashSecret(token.slice(dot + 1)))) return undefined;
    return { id: stored.id, role: stored.role, partner: stored.partner };
  }

  referral(account: Hex): Referral | undefined {
    return this.#referrals.get(account);
  }

  referralsOf(partner: string): Referral[] {
    return [...this.#referrals.values()].filter((r) => r.partner === partner);
  }

  setReferral(referral: Referral): void {
    this.#referrals.set(referral.account, referral);
  }

  addDeskKey(keyId: string, publicKey: string): void {
    this.#deskKeys.set(keyId, publicKey.toLowerCase());
  }

  /** Whether a key the desk signs with is the one registered under that ID. */
  isDeskKey(keyId: string, publicKey: string): boolean {
    const known = this.#deskKeys.get(keyId);
    return known !== undefined && known === publicKey.toLowerCase();
  }

  mark(): DeskMark | null {
    return this.#mark;
  }

  setMark(mark: DeskMark): void {
    this.#mark = mark;
  }
}
