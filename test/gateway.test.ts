import { describe, expect, it } from "vitest";
import { seal } from "../src/shared/claims.ts";
import { signingKeyFromSeed } from "../src/shared/keys.ts";
import {
  ALICE,
  BOB,
  CAROL,
  call,
  createFixture,
  decodeAllocations,
  type Fixture,
  HARBOURSIDE_PAYOUT,
  NORTHLIGHT_PAYOUT,
  REWARDS,
  START,
  VAULT,
} from "./fixture.ts";

const E18 = 10n ** 18n;
const NEW_PAYOUT = "0x4a4b0000000000000000000000000000000000ff";
const DAVE = "0xda7e000000000000000000000000000000000004";

describe("desk marks", () => {
  const mark = (fx: Fixture, value: bigint, at: number) =>
    seal({ kind: "mark", vault: VAULT, value: value.toString(), at: String(at) }, fx.desk);

  it("records the desk's latest mark and reports it", async () => {
    const fx = createFixture();
    const res = await call(fx, "POST", "/v1/desk/marks", { body: mark(fx, 990_000n * E18, START) });
    expect(res.status).toBe(201);
    const report = await fx.client().report();
    expect(report.deskMark).toBe(990_000n * E18);
    expect(report.markAt).toBe(START);
  });

  it("refuses an older mark, a mark from the future and an altered mark", async () => {
    const fx = createFixture();
    expect(
      (await call(fx, "POST", "/v1/desk/marks", { body: mark(fx, 1n, START - 7200) })).status,
    ).toBe(409);
    expect(
      (await call(fx, "POST", "/v1/desk/marks", { body: mark(fx, 1n, START + 3600) })).status,
    ).toBe(400);
    const altered = {
      ...mark(fx, 1n, START),
      claims: { ...mark(fx, 1n, START).claims, value: "2" },
    };
    expect(await call(fx, "POST", "/v1/desk/marks", { body: altered })).toEqual({
      status: 403,
      body: { error: "bad signature" },
    });
  });

  it("refuses a mark signed by another key", async () => {
    const fx = createFixture();
    const stranger = signingKeyFromSeed("33".repeat(32));
    const body = seal({ kind: "mark", vault: VAULT, value: "1", at: String(START) }, stranger);
    expect(await call(fx, "POST", "/v1/desk/marks", { body })).toEqual({
      status: 403,
      body: { error: "unknown signer" },
    });
  });
});

describe("partners", () => {
  it("signs up a partner with its first key", async () => {
    const fx = createFixture();
    const res = await call(fx, "POST", "/v1/partners", {
      body: { name: "tidewater", payout: NEW_PAYOUT },
    });
    expect(res.status).toBe(201);
    const { token } = res.body as { token: string };
    const added = await call(fx, "POST", "/v1/partners/tidewater/referrals", {
      token,
      body: { accounts: [DAVE] },
    });
    expect(added.body).toEqual({ added: [DAVE], kept: [] });
  });

  it("refuses a name that is taken or malformed", async () => {
    const fx = createFixture();
    for (const name of ["harbourside", "No Caps", "x", "-dash"]) {
      const res = await call(fx, "POST", "/v1/partners", { body: { name, payout: NEW_PAYOUT } });
      expect(res.status, name).toBeGreaterThanOrEqual(400);
    }
  });

  it("lets a partner change its own payout address", async () => {
    const fx = createFixture();
    const client = fx.client();
    await client.setPayout(fx.tokens.harbourside, "harbourside", NEW_PAYOUT);
    expect(fx.store.partner("harbourside")?.payout).toBe(NEW_PAYOUT);
  });

  it("refuses another partner's key, and no key", async () => {
    const fx = createFixture();
    const body = { partner: "harbourside", payout: NEW_PAYOUT };
    const other = await call(fx, "PUT", "/v1/partners/harbourside/payout", {
      token: fx.tokens.northlight,
      body,
    });
    expect(other.status).toBe(403);
    expect((await call(fx, "PUT", "/v1/partners/harbourside/payout", { body })).status).toBe(401);
    expect(fx.store.partner("harbourside")?.payout).toBe(HARBOURSIDE_PAYOUT);
  });

  it("keeps an account with the partner that referred it first", async () => {
    const fx = createFixture();
    const res = await call(fx, "POST", "/v1/partners/northlight/referrals", {
      token: fx.tokens.northlight,
      body: { accounts: [ALICE, DAVE] },
    });
    expect(res.body).toEqual({ added: [DAVE], kept: [ALICE] });
    expect(fx.store.referral(ALICE)?.partner).toBe("harbourside");
  });

  it("lets the operator move an account to another partner", async () => {
    const fx = createFixture();
    const res = await call(fx, "POST", "/v1/partners/northlight/referrals", {
      token: fx.tokens.operator,
      body: { accounts: [CAROL], reassign: true },
    });
    expect(res.body).toEqual({ added: [CAROL], kept: [] });
    expect(fx.store.referral(CAROL)?.partner).toBe("northlight");
  });

  it("issues a signed receipt for a partner's own referral only", async () => {
    const fx = createFixture();
    const own = await call(fx, "GET", `/v1/partners/harbourside/referrals/${ALICE}/receipt`, {
      token: fx.tokens.harbourside,
    });
    expect(own.status).toBe(200);
    expect((own.body as { claims: unknown }).claims).toEqual({
      kind: "referral",
      vault: VAULT,
      partner: "harbourside",
      referred: ALICE,
      since: String(START - 80_000),
    });
    const notTheirs = await call(fx, "GET", `/v1/partners/harbourside/referrals/${BOB}/receipt`, {
      token: fx.tokens.harbourside,
    });
    expect(notTheirs.status).toBe(404);
    const otherKey = await call(fx, "GET", `/v1/partners/harbourside/referrals/${ALICE}/receipt`, {
      token: fx.tokens.northlight,
    });
    expect(otherKey.status).toBe(403);
  });
});

describe("allocations", () => {
  it("splits a budget by the shares each partner's referrals hold", async () => {
    const fx = createFixture();
    const res = await call(fx, "POST", "/v1/allocations", {
      token: fx.tokens.operator,
      body: { budget: (1_000n * E18).toString() },
    });
    expect(res.status).toBe(200);
    const { calls } = res.body as { calls: { to: string; data: string }[] };
    expect(decodeAllocations(calls)).toEqual([
      { to: REWARDS, account: HARBOURSIDE_PAYOUT, amount: 700n * E18 },
      { to: REWARDS, account: NORTHLIGHT_PAYOUT, amount: 300n * E18 },
    ]);
  });

  it("is for the operator only", async () => {
    const fx = createFixture();
    const res = await call(fx, "POST", "/v1/allocations", {
      token: fx.tokens.harbourside,
      body: { budget: "1" },
    });
    expect(res.status).toBe(403);
  });
});

describe("routing", () => {
  it("answers unknown paths and methods", async () => {
    const fx = createFixture();
    expect((await call(fx, "GET", "/v1/nothing")).status).toBe(404);
    expect((await call(fx, "POST", "/v1/report")).status).toBe(405);
    expect((await call(fx, "GET", "/v1/accounts/nope/statement")).status).toBe(400);
  });
});
