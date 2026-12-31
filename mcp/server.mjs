#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { readFile } from "node:fs/promises";
import { connect } from "./regidi.mjs";

try {
  const { version } = JSON.parse(await readFile(new URL("./package.json",import.meta.url),"utf8"));
  const regidi = await connect(process.env);
  const server = new McpServer({ name:"regidi",version });
  const readOnly = {readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:true};
  const result = async action => {
    try {
      const structuredContent = await action();
      return {content:[{type:"text",text:JSON.stringify(structuredContent)}],structuredContent};
    } catch (error) {
      const safe = error instanceof Error && /^(Regidi HTTP [0-9]{3}( \(Retry-After: [0-9]+ s\))?|Regidi challenge does not match the configured identity and key version|A Regidi request is already in progress)$/.test(error.message);
      return {isError:true,content:[{type:"text",text:safe ? error.message : "Regidi could not verify or complete this request."}]};
    }
  };
  server.registerTool("regidi_identity",{
    title:"Verify Regidi identity",description:"Prove possession of the configured agent key and read its current Regidi-ID, level and version.",
    inputSchema:z.strictObject({}),annotations:readOnly,
  },() => result(regidi.identity));
  server.registerTool("regidi_budget",{
    title:"Read Regidi budget",description:"Read the configured L1 agent’s budget or look up an existing reservation by operation UUID. Amounts are in minor units and deadlines are Unix milliseconds.",
    inputSchema:z.strictObject({currency:z.string().regex(/^[A-Z]{3}$/),operation:z.uuid().optional()}),annotations:readOnly,
  },input => result(() => regidi.budget(input)));
  await server.connect(new StdioServerTransport());
} catch {
  console.error("Regidi MCP could not start. Check the configured origin, agent ID, version and private key file.");
  process.exitCode=1;
}
