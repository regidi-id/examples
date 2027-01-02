#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { readFile } from "node:fs/promises";
import { connect } from "./regidi.mjs";
import { connectHolder } from "./holder.mjs";

const currencies = new Set(Intl.supportedValuesOf("currency"));
const currency = z.string().regex(/^[A-Z]{3}$/).refine(value => currencies.has(value));
const description = z.string().trim().min(1).max(160);
const operation = {
  currency,
  operation: z.uuid().describe("Stable UUID of the intended operation."),
  request: z.uuid().describe("Unique UUID for this action. For a retry, reuse it with identical input."),
};
const purchase = { ...operation, amount: z.number().int().positive().describe("Amount in integer minor units.") };
const reservation = z.strictObject({ ...purchase, concept: description.optional() });
const report = z.strictObject({
  ...purchase,
  concept: description,
  merchant: description.optional(),
  category: description.optional(),
  reference: description.optional(),
  occurred: z.number().int().positive().optional().describe("Declared time in Unix milliseconds."),
});
const spendingTools = [
  ["regidi_evaluate", "evaluate", "Evaluate an amount against the configured L1 agent’s current budget without placing a reservation.", reservation],
  ["regidi_reserve", "reserve", "Place a temporary reservation for an intended operation. This does not make a purchase.", reservation],
  ["regidi_replace_reservation", "replace", "Replace the amount of an existing eligible reservation. Keep its operation UUID and use a new request UUID.", reservation],
  ["regidi_cancel_reservation", "cancel", "Cancel an eligible reservation. This does not undo an external payment.", z.strictObject(operation)],
  ["regidi_confirm_expense", "confirm", "Report the final amount of an expense already incurred against an existing reservation. Do not use to make a purchase.", report],
  ["regidi_declare_expense", "expense", "Report an expense already incurred when there is no current reservation. This does not make or verify a payment.", report],
];

try {
  const { version } = JSON.parse(await readFile(new URL("./package.json",import.meta.url),"utf8"));
  if (process.env.REGIDI_HOLDER_TOKEN_FILE) {
    await connectHolder(process.env,version,new StdioServerTransport());
  } else {
    await serveAgent(version);
  }
} catch {
  console.error("Regidi MCP could not start. Check the origin and credentials configured for the selected actor.");
  process.exitCode=1;
}

async function serveAgent(version) {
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
    inputSchema:z.strictObject({currency,operation:z.uuid().optional()}),annotations:readOnly,
  },input => result(() => regidi.budget(input)));
  server.registerTool("regidi_request_link",{
    description:"Prepare the configured L0 identity for linking. A responsible user must approve in the Regidi browser.",
    inputSchema:z.strictObject({}),annotations:{readOnlyHint:false,idempotentHint:false,destructiveHint:false},
  },()=>result(regidi.link));
  if (regidi.rotate) server.registerTool("regidi_rotate_key",{
    description:"Rotate to the operator-configured next key held locally. After success restart with the new key and version.",
    inputSchema:z.strictObject({}),annotations:{readOnlyHint:false,idempotentHint:false,destructiveHint:true},
  },()=>result(regidi.rotate));
  server.registerTool("regidi_control_dispatch",{
    description:"Submit a dispatch envelope already signed by the agent and the separate executor.",
    inputSchema:z.strictObject({proof:z.record(z.string(),z.json())}),
    annotations:{readOnlyHint:false,idempotentHint:false,destructiveHint:false},
  },({proof})=>result(()=>regidi.dispatch(proof)));
  for (const [name, kind, description, inputSchema] of spendingTools) {
    server.registerTool(name, {
      description, inputSchema,
      annotations: {readOnlyHint:false, destructiveHint:kind==="replace" || kind==="cancel", idempotentHint:true, openWorldHint:true},
    }, input => result(() => regidi.spend({...input,kind})));
  }
  await server.connect(new StdioServerTransport());
}
