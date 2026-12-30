// Single-process test relying party. Use a trusted HTTPS edge for remote trials.
import { createServer } from "node:http";
import { trial } from "./handler.mjs";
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
const handler = trial(client, Number(TX_SECONDS), {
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
}, {allowEmail:process.env.REGIDI_ALLOW_EMAIL==="true"});
createServer(handler).listen(Number(PORT), BIND_HOST, () => console.log("Agent test ready"));
