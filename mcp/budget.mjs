// A read-only example. Pass the existing non-exportable P-256 CryptoKey.
// For a retry keep "command" unchanged and sign again with a new nonce.
export async function readBudget({ origin, agent, version, currency, operation, privateKey, transport = fetch }) {
  const command = JSON.stringify({ kind: "summary", agent, currency, operation, request: crypto.randomUUID() });
  const endpoint = new URL("/api/v1/integration/spending", origin);
  if (endpoint.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(endpoint.hostname)) {
    throw new Error("HTTPS required");
  }
  const issued = Date.now();
  const nonce = crypto.randomUUID();
  const payload = JSON.stringify([
    "regidi-spend-v1",
    "POST",
    endpoint.href,
    agent,
    version,
    issued,
    nonce,
    command,
  ]);
  const raw = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    privateKey,
    new TextEncoder().encode(payload),
  );
  const signature = btoa(String.fromCharCode(...new Uint8Array(raw)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
  const response = await transport(endpoint, {
    method: "POST",
    credentials: "omit",
    redirect: "error",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ agent, version, issued, nonce, command, signature }),
  });
  if (!response.ok) throw new Error("Regidi HTTP " + response.status);
  return response.json();
}
