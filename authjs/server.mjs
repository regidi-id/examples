import { Auth } from "@auth/core";
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { regidi } from "./regidi-provider.mjs";
const site = new URL(process.env.AUTH_URL);
if (site.hostname !== "localhost") throw Error("Local only");
const config = {
  providers: [regidi()],
  secret: randomBytes(32).toString("hex"),
  trustHost: true,
  basePath: "/api/auth",
  callbacks: {
    jwt({ token, account, profile }) {
      if (account) {
        token.sub = profile.sub;
        token.level = profile.level;
      }
      return token;
    },
    session({ session, token }) {
      return { expires: session.expires, agent: { sub: token.sub, level: token.level } };
    },
  },
};
createServer(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
  if (req.headers.host !== site.host) return res.writeHead(400).end();
  if (req.url === "/")
    return res.writeHead(200, { "Content-Type": "text/html" }).end(`<button>Regidi-ID</button>
 <script>document.querySelector("button").onclick=async()=>{
 const {csrfToken}=await fetch("/api/auth/csrf").then(r=>r.json());
 const result=await fetch("/api/auth/signin/regidi",{method:"POST",headers:{"X-Auth-Return-Redirect":"1"},body:new URLSearchParams({csrfToken,callbackUrl:location.origin+"/"})});
 location.assign((await result.json()).url);
 }</script>`);
  const url = new URL(req.url, site);
  if (
    url.origin !== site.origin ||
    !["csrf", "session", "signin/regidi", "callback/regidi"].some((s) => url.pathname === "/api/auth/" + s)
  )
    return res.writeHead(404).end();
  const request = new Request(url, {
    headers: req.headers,
    method: req.method,
    ...(req.method === "POST" ? { body: req, duplex: "half" } : {}),
  });
  const response = await Auth(request, config);
  for (const [k, v] of response.headers) if (k !== "set-cookie") res.setHeader(k, v);
  res.setHeader("set-cookie", response.headers.getSetCookie());
  res.writeHead(response.status).end(Buffer.from(await response.arrayBuffer()));
}).listen(Number(site.port), site.hostname, () => console.log("Auth ready"));
