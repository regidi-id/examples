import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { ListToolsRequestSchema, CallToolRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { constants } from "node:fs";
import { open } from "node:fs/promises";
import { isAbsolute } from "node:path";

export const holderToken = /^(US|EU|LO)\.[A-Za-z0-9_-]{43}$/;

export function holderEndpoint(value = "https://app.regidi.com") {
  const origin = new URL(value);
  if (origin.href !== origin.origin + "/" ||
      !(origin.protocol === "https:" ||
        (origin.protocol === "http:" && ["localhost","127.0.0.1"].includes(origin.hostname)))) {
    throw new Error("Use an HTTPS Regidi origin or a loopback test origin.");
  }
  return new URL("/mcp/holder",origin);
}

async function readToken(path) {
  if (!isAbsolute(path ?? "") || !process.getuid || constants.O_NOFOLLOW == null) throw new Error();
  const file = await open(path,constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  const bytes = Buffer.alloc(64);
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.uid !== process.getuid() || (stat.mode & 0o777) !== 0o600 || stat.nlink !== 1 ||
        stat.size >= bytes.length) throw new Error();
    const {bytesRead} = await file.read(bytes,0,bytes.length,0);
    const token = bytes.subarray(0,bytesRead).toString("utf8").trim();
    if (!holderToken.test(token)) throw new Error();
    return token;
  } finally {
    bytes.fill(0);
    await file.close();
  }
}

export async function connectHolder(env, version, transport) {
  if (env.REGIDI_AGENT_ID || env.REGIDI_KEY_FILE || env.REGIDI_KEY_VERSION || env.REGIDI_NEXT_KEY_FILE) throw new Error();
  const endpoint = holderEndpoint(env.REGIDI_ORIGIN);
  const token = await readToken(env.REGIDI_HOLDER_TOKEN_FILE);
  const remote = new Client({name:"regidi-holder-stdio",version});
  const http = new StreamableHTTPClientTransport(endpoint,{
    requestInit:{headers:{Authorization:"Bearer "+token},redirect:"error"},
    fetch:(url,init) => {
      if (String(url) !== endpoint.href) throw new Error();
      return fetch(endpoint,{...init,redirect:"error"});
    },
  });
  await remote.connect(http);
  const local = new Server({name:"regidi-holder",version},{capabilities:{tools:{}}});
  local.setRequestHandler(ListToolsRequestSchema,request=>remote.listTools(request.params));
  local.setRequestHandler(CallToolRequestSchema,async request=>{
    try {
      return await remote.callTool(request.params);
    } catch {
      return {isError:true,content:[{type:"text",text:"Regidi rejected the request. Check the holder authorization or reconnect."}]};
    }
  });
  local.onclose = () => void remote.close().catch(()=>{});
  await local.connect(transport);
}
