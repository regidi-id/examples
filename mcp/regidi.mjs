import { constants } from "node:fs";
import { open } from "node:fs/promises";
import { createHash, randomBytes } from "node:crypto";
import { isAbsolute } from "node:path";
import { readBudget, requestSpending } from "./budget.mjs";

const suite = { name: "ECDSA", namedCurve: "P-256" };
const agentPattern = /^ag_[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const keyPart = /^[A-Za-z0-9_-]{43}$/;
const route = "/api/v1/integration/";
const hash = value => createHash("sha256").update(value,"utf8").digest("base64url");

async function keyFromFile(path) {
  if (!isAbsolute(path ?? "") || constants.O_NOFOLLOW == null || !process.getuid)
    throw new Error("Use an absolute private key path on a supported Unix host");
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const info = await file.stat();
    if (!info.isFile() || info.uid !== process.getuid() || (info.mode & 0o777) !== 0o600 || info.size > 4096)
      throw new Error("The credential must be a 0600 regular file owned by the server user");
    const bytes = Buffer.alloc(4097);
    const { bytesRead } = await file.read(bytes,0,bytes.length,0);
    if (bytesRead > 4096) throw new Error("Invalid credential length");
    try {
      const {kty,crv,x,y,d} = JSON.parse(bytes.subarray(0,bytesRead).toString("utf8"));
      if (kty !== "EC" || crv !== "P-256" || ![x,y,d].every(part => typeof part === "string" && keyPart.test(part)))
        throw new Error("Expected a private P-256 JWK");
      return {
        thumb: hash(JSON.stringify({crv,kty,x,y})),
        publicKey:{kty,crv,x,y},
        privateKey: await crypto.subtle.importKey("jwk",{kty,crv,x,y,d},suite,false,["sign"]),
      };
    } finally { bytes.fill(0); }
  } finally { await file.close(); }
}

async function sign(privateKey,payload) {
  return Buffer.from(await crypto.subtle.sign({name:"ECDSA",hash:"SHA-256"},privateKey,
    new TextEncoder().encode(payload))).toString("base64url");
}

async function boundedJSON(response) {
  const reader = response.body?.getReader();
  if (!reader) throw new Error("Invalid service response");
  const parts=[];
  let size=0;
  try {
    for (;;) {
      const {done,value} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 65536) throw new Error("Service response too large");
      parts.push(value);
    }
    return JSON.parse(Buffer.concat(parts,size).toString("utf8"));
  } finally { await reader.cancel().catch(()=>{}); }
}

export async function connect(env) {
  const endpoint = new URL(env.REGIDI_ORIGIN ?? "https://app.regidi.com");
  const loopback = endpoint.protocol === "http:" && ["localhost","127.0.0.1"].includes(endpoint.hostname);
  if ((!loopback && endpoint.protocol !== "https:") || endpoint.username || endpoint.password ||
      endpoint.pathname !== "/" || endpoint.search || endpoint.hash) throw new Error("Invalid Regidi origin");
  const agent = env.REGIDI_AGENT_ID;
  const version = Number(env.REGIDI_KEY_VERSION);
  if (!agentPattern.test(agent ?? "") || !Number.isSafeInteger(version) || version < 1)
    throw new Error("Set the existing Regidi-ID and current key version");
  const origin = endpoint.origin;
  const {privateKey,thumb} = await keyFromFile(env.REGIDI_KEY_FILE);
  let active = false;
  async function serial(action) {
    if (active) throw new Error("A Regidi request is already in progress");
    active = true;
    try { return await action(); } finally { active = false; }
  }
  async function wire(url,init) {
    if (new URL(url).origin !== origin) throw new Error("Unexpected Regidi origin");
    const response = await fetch(url,{...init,redirect:"error",credentials:"omit",signal:AbortSignal.timeout(15000)});
    if (!response.ok) {
      const retry=response.headers.get("Retry-After");
      await response.body?.cancel().catch(()=>{});
      throw new Error("Regidi HTTP "+response.status+(retry && /^\d{1,7}$/.test(retry) ? " (Retry-After: "+retry+" s)" : ""));
    }
    return boundedJSON(response);
  }
  const post = (path,body) => wire(origin+route+path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
  const spendingTransport = async (url, init) => Response.json(await wire(url, init));
  const spendingOptions = { origin, agent, version, privateKey, transport: spendingTransport };

  async function prove(purpose, next) {
    const nonce = randomBytes(32).toString("base64url");
    const expiresAt = Date.now()+90000;
    const initiation = JSON.stringify(["regidi-agent-init-v1",origin,origin+route+"challenges",purpose,agent,nonce,expiresAt,next?.thumb ?? null]);
    const challenge = await post("challenges",{purpose,agentId:agent,...(next && {publicKey:next.publicKey}),
      initiation:{nonce,expiresAt,signature:await sign(privateKey,initiation)}});
    const challengeId = hash(initiation);
    const expected = JSON.stringify(["regidi-agent-proof-v1",origin,origin+route+"proofs",purpose,challengeId,agent,agent,version,thumb,next?.thumb ?? null,expiresAt]);
    if (challenge?.algorithm !== "ES256" || challenge.challengeId !== challengeId ||
        challenge.expiresAt !== expiresAt || challenge.payload !== expected || expiresAt <= Date.now())
      throw new Error("Regidi challenge does not match the configured identity and key version");
    return post("proofs",{challengeId,signature:await sign(privateKey,expected),
      ...(next && {newSignature:await sign(next.privateKey,expected)})});
  }

  return {
    identity: () => serial(async () => {
      const result = await prove("identity");
      if (result?.id !== agent || result.keyVersion !== version || !["L0","L1"].includes(result.level) || result.state !== "active")
        throw new Error("Unexpected identity response from Regidi");
      return { id:agent, level:result.level, keyVersion:version, state:result.state };
    }),
    link: () => serial(() => prove("link")),
    rotate: env.REGIDI_NEXT_KEY_FILE ? () => serial(async () => {
      const next = await keyFromFile(env.REGIDI_NEXT_KEY_FILE);
      if (next.thumb === thumb) throw new Error("The replacement key must be different");
      return prove("rotate",next);
    }) : undefined,
    dispatch: proof => serial(() => {
      if (proof.intent?.agent !== agent || proof.intent?.version !== version) throw new Error("Invalid dispatch subject");
      return post("control",proof);
    }),
    budget: ({currency,operation}) => serial(async () => {
      const summary = await readBudget({ ...spendingOptions, currency, operation });
      if (summary.currency !== currency || !Number.isSafeInteger(summary.validUntil) || !Number.isFinite(summary.maximum))
        throw new Error("Unexpected budget response from Regidi");
      const {available,used,reserved,maximum,validUntil,authorizationUntil,reservation} = summary;
      return {currency,available,used,reserved,maximum,validUntil,authorizationUntil,
        ...(operation && reservation?.operation === operation ? {reservation:{
          operation,amount:reservation.amount,currency:reservation.currency,expires:reservation.expires,source:reservation.source,
        }} : {})};
    }),
    spend: input => serial(async () => {
      const result = await requestSpending({ ...spendingOptions, input });
      const reusedReservation = input.kind === "reserve" && result?.kind === "replace" && result.reused === true;
      if ((!reusedReservation && result?.kind !== input.kind) || result.currency !== input.currency ||
          !Number.isSafeInteger(result.seq) || !Number.isSafeInteger(result.amount) ||
          !["allowed", "limit", "no_plan", "recorded", "review", "uncovered", "excess"].includes(result.outcome) ||
          (result.expires !== null && !Number.isSafeInteger(result.expires))) {
        throw new Error("Unexpected spending response from Regidi");
      }
      const { seq, kind, amount, currency, outcome, expires, reused } = result;
      return {
        seq, kind, request: input.request, operation: input.operation, amount, currency, outcome, expires,
        ...(reused === true ? { reused } : {}),
      };
    }),
  };
}
