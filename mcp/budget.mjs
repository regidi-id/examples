// For a retry keep the request UUID and command fields unchanged.
// Each attempt has its own signed nonce.
export async function requestSpending({ origin, agent, version, input, privateKey, transport = fetch }) {
  const command = JSON.stringify({ ...input, agent });
  const endpoint = new URL("/api/v1/integration/spending", origin);
  const loopback = endpoint.protocol === "http:" && ["localhost", "127.0.0.1"].includes(endpoint.hostname);
  if ((endpoint.protocol !== "https:" && !loopback) || endpoint.username || endpoint.password) {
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

export function readBudget({ currency, operation, ...options }) {
  return requestSpending({
    ...options,
    input: { kind: "summary", currency, operation, request: crypto.randomUUID() },
  });
}
