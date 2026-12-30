import { agentRoutes } from "@regidi-id/sdk/node";
const discoveryPath = "/auth/regidi/discovery";
const discoveryLink = `<${discoveryPath}>; rel="service-desc"; type="application/json"`;

export function trial(client, transactionSeconds, store, {allowEmail=false}={}) {
  const site = client.callback;
  if (site.pathname !== "/auth/regidi/callback" || site.origin === client.issuer) throw Error("callback");
  const routes = agentRoutes({ client, transactionSeconds, store });
  const guide = {
    name: "Regidi-ID",
    version: 1,
    origin: site.origin,
    issuer: client.issuer,
    client_id: client.clientId,
    redirect_uri: site.href,
    scope: "openid",
    scopes_supported: allowEmail ? ["openid","email"] : ["openid"],
    discovery: client.issuer + "/.well-known/openid-configuration",
    instructions: client.issuer + "/agent-login.md",
    identity: client.issuer + "/integration-agents.json",
    operations: {
      start: { method: "POST", path: "/auth/regidi/start", content_type: "application/json", body: {}, ...(allowEmail ? {email_body:{email:true}}:{}) },
      callback: { method: "GET", url: site.href },
      userinfo: { method: "GET", path: "/auth/regidi/me" },
      logout: { method: "POST", path: "/auth/regidi/logout", content_type: "application/json", body: {} },
    },
    identity_paths: {
      existing:
        "Reuse your current Regidi-ID, key version and durable signer. If the key is missing or prior identity is uncertain, stop for recovery. Never replace an identity to retry login.",
      first_use:
        "Only if you have never had a Regidi-ID and enrollment is authorized, read the identity contract and its server URL. Persist a new ES256 key securely before enrollment. Follow /integration/enrollment/challenges and /integration/enrollment/proofs. Persist the resulting L0 identifier and key version with the signer reference. Stop if durable storage is unavailable. Never send private material.",
    },
    steps: [
      "Use a private HTTP client with a cookie jar. Verify the issuer and intended application independently. Read identity_paths and select the applicable path before starting. Never send a private key.",
      "POST {} as application/json to /auth/regidi/start with Origin equal to this application origin. Keep this site's cookie private. Follow the returned url only on the verified issuer with Accept: application/json. Keep resume and state private.",
      ...(allowEmail ? ["Only when email is explicitly requested, send the email_body shown under operations.start. The resulting openid email request requires the responsible person’s standing permission to share a verified address. Stop on email_not_authorized or connection_revoked."] : []),
      "Verify the request JWT using the issuer guide and discovery document. Its aud must equal the complete URL in agent_login.proof. Its exp is in Unix seconds. Check signature, issuer, expiry, client, exact redirect and scope. Use your own ES256 signer. Stop when authorization is refused or rate limited. Do not poll.",
      "Only when ready, POST resume and state as JSON to agent_login.finish. Verify the resulting redirect URI, state and iss. GET the callback using the original application cookie jar. Its 303 is a navigation response. Verify authentication at the protected resource.",
      "GET /auth/regidi/me with that jar. Success requires HTTP 200 with actor_type agent and your own sub. Report only the outcome and level. POST {} to /auth/regidi/logout with the same Origin and JSON headers to sign out. Confirm GET /auth/regidi/me now returns 401. If access is revoked during testing, never retry with another identity.",
    ],
  };
  return async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (req.headers.host !== site.host) return res.writeHead(400).end();
    if (await routes(req, res)) return;
    const url = new URL(site.origin + req.url);
    const reading = req.method === "GET" || req.method === "HEAD";
    if (reading && url.pathname === "/") {
      res.setHeader("Link", discoveryLink);
      res.setHeader("Vary", "Accept");
    }
    if (reading && url.pathname === "/" && url.searchParams.get("format") !== "json" && req.headers.accept?.includes("text/html")) {
      res.setHeader(
        "Content-Security-Policy",
        "default-src 'none'; style-src 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'",
      );
      return res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(req.method === "GET" ? page(allowEmail) : undefined);
    }
    if (req.method === "GET" && req.url === "/trial.js")
      return res.writeHead(200, { "Content-Type": "text/javascript" }).end(script);
    if (reading && (url.pathname === "/" || url.pathname === discoveryPath))
      return res
        .writeHead(200, { "Content-Type": "application/json; charset=utf-8" })
        .end(req.method === "GET" ? JSON.stringify(guide, null, 2) : undefined);
    res.writeHead(404).end();
  };
}
const page = allowEmail => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Regidi-ID · Agent Login</title>
<style>
:root{color-scheme:light dark;font:17px system-ui;background:light-dark(#eef3f2,#0a1719);color:light-dark(#122e32,#edf7f6)}
body{margin:0;display:grid;place-items:center;min-height:100svh}
main{width:min(86vw,27rem);padding-block:2em}small{letter-spacing:.15em;font-weight:650;color:light-dark(#00665b,#68deca)}
h1{font-size:clamp(2rem,7vw,3.1rem);line-height:1.1;letter-spacing:-.035em;margin:.55em 0}p{line-height:1.6}
button{background:light-dark(#103c3e,#85efdb);color:light-dark(white,#102529);border:0;border-radius:.8em;font:bold 1.1rem system-ui;padding:.95em;width:100%;cursor:pointer;margin:1em 0}
a{color:inherit}button:focus-visible,a:focus-visible{outline:3px solid #df8b26;outline-offset:5px}
</style>
<main><small>REGIDI · TEST</small><h1>Agent Login</h1><p role="status"></p>${allowEmail ? `<label><input type="checkbox" name="email"><span></span></label>` : ""}<button disabled>Regidi-ID</button><a href="${discoveryPath}" rel="service-desc" type="application/json">JSON</a></main><script src="/trial.js"></script></html>`;
const script = `const labels={
 en:['Agent sign-in','Test environment','Sign out','Access denied'],
 es:['Acceso de agentes','Entorno de ensayo','Cerrar sesión','Acceso denegado'],
 pt:['Acesso de agentes','Ambiente de teste','Sair','Acesso negado'],
 fr:['Connexion des agents','Environnement de test','Déconnexion','Accès refusé'],
 de:['Agentenanmeldung','Testumgebung','Abmelden','Zugriff verweigert'],
 it:['Accesso agenti','Ambiente di prova','Esci','Accesso negato'],
 ja:['エージェントログイン','テスト環境','ログアウト','アクセス拒否'],
 hi:['एजेंट लॉगिन','परीक्षण परिवेश','साइन आउट','प्रवेश अस्वीकृत'],
 ar:['تسجيل دخول الوكلاء','بيئة الاختبار','تسجيل الخروج','تم رفض الوصول']};
const mailLabels={en:'Request email with consent',es:'Solicitar correo con consentimiento',pt:'Solicitar e-mail com consentimento',fr:'Demander l’adresse e-mail avec consentement',de:'E-Mail mit Zustimmung anfordern',it:'Richiedi email con consenso',ja:'同意を得てメールを要求',hi:'सहमति के साथ ईमेल माँगें',ar:'طلب البريد الإلكتروني بالموافقة'};
const lang=navigator.languages.map(x=>x.split('-')[0]).find(x=>labels[x])||'en';
document.documentElement.lang=lang;document.documentElement.dir=lang==='ar'?'rtl':'ltr';
const [title,test,out,denied]=labels[lang],b=document.querySelector('button'),p=document.querySelector('p'),email=document.querySelector('input[name=email]');
if(email)email.nextElementSibling.textContent=mailLabels[lang];
document.querySelector('h1').textContent=title;p.textContent=test;
async function init(){
 const r=await fetch('/auth/regidi/me');
 const active=r.status!==401;
 if(r.ok){const m=await r.json();p.textContent=test+' · '+m.actor_type+' · '+m.level}
 else if(active)p.textContent=denied;
 if(active){b.textContent=out;if(email)email.closest('label').hidden=true;}
 b.disabled=false;
 b.onclick=async()=>{b.disabled=true;try{
 const response=await fetch('/auth/regidi/'+(active?'logout':'start'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(!active && email?.checked ? {email:true} : {})});
 if(!response.ok)throw Error();
 if(active)location.replace('/');else location.assign((await response.json()).url);
 }catch{p.textContent=denied;b.disabled=false}}
}
init().catch(()=>p.textContent=denied)`;
