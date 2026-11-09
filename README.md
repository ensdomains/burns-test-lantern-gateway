# Lantern gateway

> [!WARNING]
> **This is test material for an automated code audit tool, not a real service.** It has never
> been reviewed or deployed, and it is not maintained. Do not run it in production, copy it into
> other projects, or rely on anything it signs.

The off-chain side of Lantern, a USDL savings vault. Two parts share a little code:

- **The gateway**, run by Lantern's operator, reads the vault and signs what it reads: reports of
  the vault's totals (with the lending desk's latest mark of what it has lent out), and statements
  of one account's position for partners that lend against vault shares. It also runs the
  referral programme: wallets and apps sign up as partners, record the depositors they brought in,
  and are paid referral rewards from the vault's reward pool.
- **The client library**, used by wallets and partners, fetches and verifies the gateway's signed
  data, quotes deposits and redemptions from it, and builds the vault's contract calls.

Nothing here needs a chain to run its tests: the gateway reads the vault through a `VaultReader`
(`MemoryReader` in tests, `RpcReader` in production), and contract calls are calldata that a wallet
or the operator sends.

## Layout

| Path                         | What it does                                                       |
| ---------------------------- | ------------------------------------------------------------------ |
| `src/shared/claims.ts`       | Signed claims: the bytes a signature covers, envelopes             |
| `src/shared/keys.ts`         | Ed25519 keys and key IDs                                           |
| `src/shared/abi.ts`          | The vault, USDL and reward pool calls, and their encoding          |
| `src/shared/hex.ts`          | Hex and address helpers                                            |
| `src/client/verify.ts`       | Checks signed reports and statements                               |
| `src/client/client.ts`       | `LanternClient`: verified reads, quotes, contract calls            |
| `src/gateway/gateway.ts`     | Routes                                                             |
| `src/gateway/reports.ts`     | Signed reports and statements                                      |
| `src/gateway/marks.ts`       | The desk's signed marks                                            |
| `src/gateway/partners.ts`    | Partner sign-up, payout addresses, referrals and referral receipts |
| `src/gateway/allocations.ts` | Splitting a reward budget between partners as `allocate` calls     |
| `src/gateway/auth.ts`        | API keys                                                           |
| `src/gateway/store.ts`       | What the gateway keeps                                             |
| `src/gateway/reader.ts`      | Reading the vault; `chain.ts` reads it over JSON-RPC               |
| `src/gateway/server.ts`      | HTTP server, and an in-process `fetch`                             |

## API

| Request                                                          | Who                                   | Answer                               |
| ---------------------------------------------------------------- | ------------------------------------- | ------------------------------------ |
| `GET /v1/report`                                                 | anyone                                | signed report                        |
| `GET /v1/accounts/:account/statement?reference=`                 | anyone                                | signed statement                     |
| `POST /v1/desk/marks`                                            | the desk (signed)                     | the mark recorded                    |
| `POST /v1/partners` `{ name, payout }`                           | anyone                                | the partner and its first API key    |
| `PUT /v1/partners/:partner/payout` `{ partner, payout }`         | the partner                           | the partner                          |
| `POST /v1/partners/:partner/referrals` `{ accounts, reassign? }` | the partner; the operator to reassign | accounts added and kept              |
| `GET /v1/partners/:partner/referrals/:account/receipt`           | the partner                           | signed referral receipt              |
| `POST /v1/allocations` `{ budget }`                              | the operator                          | `allocate` calls for the reward pool |

## Build and test

```sh
pnpm install
pnpm test
pnpm typecheck
```

Node 22.18 or later runs the TypeScript sources directly. `test/fixture.ts` wires a gateway and a
client over an in-memory vault.
