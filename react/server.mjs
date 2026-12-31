import {regidi} from "./regidi-provider.mjs";
import {createServer} from "node:http";
import {randomBytes} from "node:crypto";
import {build} from "esbuild";
const {APP_URL,HUMAN_CODE,STORE_LIMIT,TX_SECONDS}=process.env;
const site=new URL(APP_URL);
if(site.hostname!=="localhost"||!HUMAN_CODE||!(Number(STORE_LIMIT)>0))throw Error("Local example only");
const js=(await build({entryPoints:["app.jsx"],bundle:true,write:false})).outputFiles[0].contents;
let code=HUMAN_CODE,human;
const records=new Map();
const store={
 put(id,value){
  for(const [key,item] of records)if(item.expires<=Date.now())records.delete(key);
  if(records.size>=Number(STORE_LIMIT))throw Error("Full");
  records.set(id,value);
 },
 get:id=>records.get(id),
 take(id){const value=records.get(id);records.delete(id);return value}
};
const login=regidi({store,transactionSeconds:Number(TX_SECONDS)});
createServer(async(req,res)=>{
 if(await login(req,res))return;
 res.setHeader("Cache-Control","no-store");
 if(req.headers.host!==site.host)return res.writeHead(400).end();
 if(req.url==="/human"&&req.method==="POST"&&code&&req.headers.authorization==="Bearer "+code){
  code=null; human=randomBytes(32).toString("hex");
  return res.writeHead(204,{"Set-Cookie":"human="+human+"; HttpOnly; SameSite=Strict; Path=/"}).end();
 }
 if(req.url==="/human")return res.writeHead(human&&req.headers.cookie?.split(/; */).includes("human="+human)?200:401).end();
 if(req.url==="/app.js")return res.writeHead(200,{"Content-Type":"text/javascript"}).end(js);
 if(req.url!=="/")return res.writeHead(404).end();
 res.writeHead(200,{"Content-Type":"text/html;charset=utf-8"}).end('<!doctype html><html lang="es"><meta name="viewport" content="width=device-width"><style>body{font:1rem system-ui;background:#f5f5ef;color:#202820}main{max-width:24rem;margin:12vh auto;background:white;border-radius:1.5rem;padding:2rem;display:grid;gap:1.4rem}small{letter-spacing:.25em;font-weight:bold;color:#387054}h1{margin:0;line-height:1.1}button{font:inherit;cursor:pointer}main>button{background:#214c3b;color:white;border:none;border-radius:2rem;padding:.85rem}output{overflow-wrap:anywhere;line-height:1.6}output:empty{display:none}@media(prefers-color-scheme:dark){body{color-scheme:dark;background:#171714;color:#faf9f4}main{background:#20211e}small{color:#a7d8bc}main>button{background:#315b4a;color:#faf9f4}}</style><title>Studio</title><div id="root"></div><script src="/app.js"></script></html>');
}).listen(Number(site.port),site.hostname,()=>console.log("Studio ready"));
