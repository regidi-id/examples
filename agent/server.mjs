// Single-process test relying party. Use a trusted HTTPS edge for remote trials.
import { createServer } from "node:http";
import { agentRoutes } from "@regidi-id/sdk/node";
import { createClient } from "@regidi-id/sdk/server";
const { BIND_HOST, PORT, TX_SECONDS, STORE_LIMIT } = process.env;
const client = createClient();
const site = client.callback;
const capacity = Number(STORE_LIMIT);
if (
  !BIND_HOST ||
  !Number.isSafeInteger(capacity) ||
  capacity <= 0 ||
  !Number.isSafeInteger(Number(TX_SECONDS)) ||
  Number(TX_SECONDS) <= 0 ||
  !Number.isInteger(Number(PORT)) ||
  Number(PORT) > 65535 ||
  Number(PORT) <= 0 ||
  site.pathname !== "/auth/regidi/callback" ||
  site.origin === client.issuer ||
  (site.protocol !== "https:" && !["localhost", "127.0.0.1", "::1"].includes(BIND_HOST))
)
  throw Error("Check host, port, limits and callback");
const records = new Map();
const routes = agentRoutes({
  client,
  transactionSeconds: Number(TX_SECONDS),
  store: {
    put(key, item) {
      for (const [id, record] of records) if (record.expires <= Date.now()) records.delete(id);
      if (records.size >= capacity) throw Error("Capacity reached");
      records.set(key, item);
    },
    get: (key) => records.get(key),
    take(key) {
      const item = records.get(key);
      records.delete(key);
      return item;
    },
  },
});
const guide = {
  name: "Regidi-ID",
  origin: site.origin,
  issuer: client.issuer,
  client_id: client.clientId,
  redirect_uri: site.href,
  scope: "openid",
  discovery: client.issuer + "/.well-known/openid-configuration",
  instructions: client.issuer + "/agent-login.md",
  identity: client.issuer + "/integration-agents.json",
  identity_paths: {
    existing: "Reuse your current Regidi-ID, key version and durable signer. If the key is missing or prior identity is uncertain, stop for recovery. Never replace an identity to retry login.",
    first_use: "Only if you have never had a Regidi-ID and enrollment is authorized, read the identity contract and its server URL. Persist a new ES256 key securely before enrollment. Follow /integration/enrollment/challenges and /integration/enrollment/proofs. Persist the resulting L0 identifier and key version with the signer reference. Stop if durable storage is unavailable. Never send private material.",
  },
  steps: [
    "Use a private HTTP client with a cookie jar. Verify the issuer and intended application independently. Read identity_paths and select the applicable path before starting. Never send a private key.",
    "POST {} as application/json to /auth/regidi/start with Origin equal to this application origin. Keep this site's cookie private. Follow the returned url only on the verified issuer with Accept: application/json. Keep resume and state private.",
    "Verify the request JWT using the issuer guide and discovery document. Check signature, issuer, audience, expiration, client, exact redirect and scope. Use your own ES256 signer for agent_login.proof. Stop for required owner consent, denial or a rate limit. Do not poll.",
    "Only when ready, POST resume and state as JSON to agent_login.finish. Verify the resulting redirect URI, state and iss. GET the callback using the original application cookie jar. Expect a 303 to /.",
    "GET /auth/regidi/me with that jar. Success requires HTTP 200 with actor_type agent and your own sub. Report only the outcome and level. POST {} to /auth/regidi/logout with the same Origin and JSON headers to sign out. Confirm GET /auth/regidi/me now returns 401. If access is revoked during testing, never retry with another identity.",
  ],
};
createServer(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (req.headers.host !== site.host) return res.writeHead(400).end();
  if (await routes(req, res)) return;
  if (req.method === "GET" && req.url === "/")
    return res
      .writeHead(200, { "Content-Type": "application/json; charset=utf-8" })
      .end(JSON.stringify(guide, null, 2));
  res.writeHead(404).end();
}).listen(Number(PORT), BIND_HOST, () => console.log("Agent test ready"));
