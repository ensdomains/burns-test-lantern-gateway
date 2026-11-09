import { describe, expect, it, vi } from "vitest";
import { LanternClient } from "../src/client/client.ts";
import { VerifyError, verifyStatement } from "../src/client/verify.ts";
import { encodeCall } from "../src/shared/abi.ts";
import { ALICE, createFixture, GATEWAY_URL, START, USDL, VAULT } from "./fixture.ts";

const E18 = 10n ** 18n;

describe("client", () => {
  it("reads a verified report", async () => {
    const fx = createFixture();
    const report = await fx.client().report();
    expect(report.totalAssets).toBe(1_200_000n * E18);
    expect(report.totalSupply).toBe(1_000_000n * E18);
    expect(report.deskMark).toBe(950_000n * E18);
    expect(report.expires).toBe(START + 600);
  });

  it("quotes at the reported share price", async () => {
    const client = createFixture().client();
    expect(await client.quoteDeposit(1_200n * E18)).toBe(1_000_000_000_000_000_000_166n);
    expect(await client.quoteRedeem(1_000n * E18)).toBe(1_199_999_999_999_999_999_800n);
  });

  it("rejects a report whose claims were changed", async () => {
    const fx = createFixture();
    const tampered: typeof fetch = async (input, init) => {
      const res = await fx.fetch(input, init);
      const envelope = (await res.json()) as { claims: Record<string, string> };
      envelope.claims.totalAssets = "1";
      return new Response(JSON.stringify(envelope));
    };
    await expect(fx.client(tampered).report()).rejects.toThrow("bad signature");
  });

  it("rejects a report signed by a key it does not trust", async () => {
    const fx = createFixture();
    const client = new LanternClient({
      gateway: GATEWAY_URL,
      vault: VAULT,
      asset: USDL,
      trustedKeyIds: ["k_0000000000000000"],
      fetch: fx.fetch,
      now: () => START,
    });
    await expect(client.report()).rejects.toThrow("not signed by a trusted key");
  });

  it("rejects an expired report", async () => {
    const fx = createFixture();
    const report = await fx.fetch(`${GATEWAY_URL}/v1/report`).then((r) => r.json());
    vi.setSystemTime((START + 601) * 1000);
    const replay: typeof fetch = async () => new Response(JSON.stringify(report));
    await expect(fx.client(replay).report()).rejects.toThrow("has expired");
  });

  it("verifies a statement with its reference", async () => {
    const fx = createFixture();
    const statement = await fx.client().statement(ALICE, "loan-2291");
    expect(statement.shares).toBe(500_000n * E18);
    expect(statement.reference).toBe("loan-2291");

    const envelope = await fx
      .fetch(`${GATEWAY_URL}/v1/accounts/${ALICE}/statement`)
      .then((r) => r.json());
    const options = { trustedKeyIds: fx.trustedKeyIds, vault: VAULT, now: START };
    expect(verifyStatement(envelope, options).shares).toBe(500_000n * E18);
    expect(() => verifyStatement(envelope, { ...options, vault: USDL })).toThrow(VerifyError);
  });

  it("builds the vault's calls", () => {
    const client = createFixture().client();
    const [approve, deposit] = client.depositCalls(5n * E18);
    expect(approve?.to).toBe(USDL);
    expect(approve?.data).toBe(
      `0x095ea7b3${VAULT.slice(2).padStart(64, "0")}${(5n * E18).toString(16).padStart(64, "0")}`,
    );
    expect(deposit).toEqual({
      to: VAULT,
      data: encodeCall("deposit(uint256)", [{ type: "uint256", value: 5n * E18 }]),
    });
    expect(client.redeemCall(1n).data).toBe(`0xaa2f892d${"1".padStart(64, "0")}`);
    expect(client.claimCall()).toEqual({ to: VAULT, data: "0x4e71d92d" });
    expect(() => client.redeemCall(-1n)).toThrow("out of range");
  });
});
