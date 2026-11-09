/**
 * Starts the gateway from its environment:
 *
 *   GATEWAY_SEED   32-byte hex seed of the gateway's signing key
 *   RPC_URL        JSON-RPC endpoint the vault is read from
 *   VAULT          the vault's address
 *   REWARDS        the reward pool's address
 *   DESK_KEYS      the desk's public keys, comma-separated hex
 *   PORT           default 8787
 */
import { normalizeAddress } from "../shared/hex.ts";
import { keyIdOf, signingKeyFromSeed } from "../shared/keys.ts";
import { RpcReader } from "./chain.ts";
import { createGateway } from "./gateway.ts";
import { listen } from "./server.ts";
import { MemoryStore } from "./store.ts";

function required(name: string): string {
  const value = process.env[name];
  if (value === undefined || value === "") throw new Error(`${name} is not set`);
  return value;
}

const vault = normalizeAddress(required("VAULT"));
const store = new MemoryStore();
for (const publicKey of required("DESK_KEYS").split(",")) {
  store.addDeskKey(keyIdOf(publicKey.trim()), publicKey.trim());
}
const operator = store.issueKey("operator", null);
const signer = signingKeyFromSeed(required("GATEWAY_SEED"));

const gateway = createGateway({
  reader: new RpcReader({ url: required("RPC_URL"), vault }),
  store,
  signer,
  vault,
  rewards: normalizeAddress(required("REWARDS")),
  ttl: 600,
  now: () => Math.floor(Date.now() / 1000),
});
const port = Number(process.env.PORT ?? 8787);
listen(gateway, port);
console.log(`gateway on :${port}, signing as ${signer.keyId}`);
console.log(`operator API key: ${operator.token}`);
