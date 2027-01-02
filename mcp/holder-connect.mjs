#!/usr/bin/env node
import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { open } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { holderEndpoint, holderToken } from "./holder.mjs";

async function authorize() {
  const resource = holderEndpoint(process.env.REGIDI_ORIGIN);
  const redirect = new URL(process.env.REGIDI_HOLDER_REDIRECT);
  const client = process.env.REGIDI_HOLDER_CLIENT_ID;
  const destination = process.env.REGIDI_HOLDER_TOKEN_FILE;
  if (!process.getuid || !/^[A-Za-z0-9_-]{1,80}$/.test(client ?? "") || !isAbsolute(destination ?? "") ||
      redirect.protocol !== "http:" || redirect.hostname !== "127.0.0.1" || !redirect.port ||
      redirect.username || redirect.password || redirect.search || redirect.hash) throw new Error();
  const state = randomBytes(32).toString("base64url");
  const verifier = randomBytes(32).toString("base64url");
  const scope = process.env.REGIDI_HOLDER_SCOPES;
  const web = new URL(resource.href + "/authorize");
  web.search = new URLSearchParams({
    response_type:"code",client_id:client,redirect_uri:redirect.href,resource:resource.href,...(scope && {scope}),state,
    code_challenge_method:"S256",code_challenge:createHash("sha256").update(verifier).digest("base64url"),
  });
  const server = createServer();
  try {
    const code = await new Promise((resolve,reject) => {
      const timer = setTimeout(()=>reject(new Error()),300_000);
      server.once("error",error=>{clearTimeout(timer);reject(error)});
      server.on("request",(request,response)=>{
        const target = URL.parse(request.url ?? "",redirect);
        const code = target?.searchParams.get("code");
        if (!target || request.method !== "GET" || request.headers.host !== redirect.host ||
            target.origin !== redirect.origin || target.pathname !== redirect.pathname ||
            target.searchParams.getAll("state").length !== 1 || target.searchParams.get("state") !== state ||
            target.searchParams.getAll("code").length !== 1 || !holderToken.test(code ?? "")) {
          response.writeHead(400,{"Cache-Control":"no-store"}).end("Invalid Regidi callback.");
          return;
        }
        clearTimeout(timer);
        response.writeHead(200,{"Content-Type":"text/plain; charset=utf-8","Cache-Control":"no-store",
          "Referrer-Policy":"no-referrer"}).end("Authorization received. Return to the Regidi terminal.");
        resolve(code);
      });
      server.listen(Number(redirect.port),redirect.hostname,()=>console.log("Open this URL in your browser:\n"+web.href));
    });
    server.close();
    const response = await fetch(resource.href+"/token",{
      method:"POST",redirect:"error",signal:AbortSignal.timeout(15_000),
      body:new URLSearchParams({grant_type:"authorization_code",code,client_id:client,
        redirect_uri:redirect.href,resource:resource.href,code_verifier:verifier}),
    });
    if (!response.ok) throw new Error();
    const {access_token:token,token_type,scope:granted} = await response.json();
    if (!holderToken.test(token ?? "") || token_type !== "Bearer" || typeof granted !== "string") throw new Error();
    const file = await open(destination,"wx",0o600);
    try { await file.writeFile(token+"\n","utf8"); } finally { await file.close(); }
    console.log("Regidi authorization saved to the configured private file.");
  } finally {
    server.closeAllConnections();
    server.close();
  }
}

authorize().catch(()=>{
  console.error("Regidi holder authorization failed. Check the registered client and loopback callback, and use a new absolute token file path.");
  process.exitCode=1;
});
