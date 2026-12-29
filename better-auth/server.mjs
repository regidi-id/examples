// Standalone local application. In-memory storage is intentionally ephemeral.
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { betterAuth } from "better-auth";
import { toNodeHandler, fromNodeHeaders } from "better-auth/node";
import { regidi } from "./regidi-provider.mjs";
const { BETTER_AUTH_URL: baseURL, REGIDI_ISSUER: issuer } = process.env;
const site = new URL(baseURL);
if (!["localhost", "127.0.0.1"].includes(site.hostname) || site.origin === issuer)
  throw Error("Use an independent loopback origin");
const auth = betterAuth({
  baseURL,
  secret: randomBytes(32).toString("hex"),
  advanced: { cookiePrefix: "atelier" },
  account: { accountLinking: { enabled: false } },
  plugins: [regidi()],
});
const handle = toNodeHandler(auth);
const server = createServer(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
  if (req.headers.host !== site.host) return res.writeHead(400).end();
  const path = new URL(req.url, baseURL).pathname;
  if (["/api/auth/sign-in/social", "/api/auth/callback/regidi", "/api/auth/sign-out"].includes(path))
    return handle(req, res);
  if (path === "/agent") {
    const session = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
    if (!session) return res.writeHead(401).end();
    const accounts = await (await auth.$context).internalAdapter.findAccounts(session.user.id);
    const account = accounts.find((a) => a.providerId === "regidi");
    if (!account?.accessToken) return res.writeHead(403).end();
    const result = await fetch(issuer + "/agent-login/userinfo", {
      headers: { Authorization: "Bearer " + account.accessToken },
      redirect: "error",
    });
    if (!result.ok) return res.writeHead(403).end();
    const info = await result.json();
    if (info.actor_type !== "agent" || info.sub !== account.accountId) return res.writeHead(403).end();
    return res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(info));
  }
  if (path !== "/") return res.writeHead(404).end();
  res.writeHead(200, { "Content-Type": "text/html;charset=utf-8" });
  res.end(`<!doctype html><html lang="es"><meta name="viewport" content="width=device-width"><title>Atelier</title>
 <style>body{font:1rem system-ui;margin:10vh auto;width:min(90%,32rem);color-scheme:light dark}button{font:inherit;padding:.7rem 2rem;border-radius:2rem;cursor:pointer}p{overflow-wrap:anywhere}</style>
 <h1>Atelier</h1><label><input type="checkbox"> Compartir correo</label><p><button>Regidi-ID</button></p><p role="status"></p>
 <script>
 document.querySelector('button').onclick=async()=>{
 const r=await fetch('/api/auth/sign-in/social',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({provider:'regidi',disableRedirect:true,callbackURL:location.origin+'/',scopes:document.querySelector('input').checked?['email']:[]})});
 if(r.ok)location.assign((await r.json()).url);
 };
 fetch('/agent').then(async r=>{if(r.ok){const a=await r.json();document.querySelector('[role=status]').textContent=[a.sub,a.level,a.email].filter(Boolean).join(' · ')}})
 </script></html>`);
});
server.listen(Number(site.port), site.hostname, () => console.log("Atelier ready"));
