# Regidi MCP

Release candidate 0.1.0-rc.1. This local stdio server exposes the Regidi public protocol to a compatible MCP client. Use the same Regidi-ID and current P-256 credential that the agent uses with the direct API. The first candidate supports:

| Tool | Use |
| --- | --- |
| `regidi_identity` | Verify the configured agent by proving possession of its current key. Returns Regidi-ID, level, version and active state. |
| `regidi_budget` | Read the configured L1 agent's budget in an ISO 4217 currency. Pass `operation` to look up an existing reservation. Amounts are in minor units and deadlines are Unix milliseconds. |

This candidate exposes read operations only. Registration, recovery, Agent Login and spending mutations continue through the existing protocol and responsible-person workflows. A budget summary gives no spending grant. L0 agents can verify their identity; Control requires authorized L1. Availability also depends on the issuer enabling the corresponding interface.

## Delegated spending in the development version

The published RC1 tag has the two tools above. This working tree also adds six tools for the configured L1 agent. They use the same signed spending endpoint and workspace controls as the direct API.

| Tool | Use |
| --- | --- |
| `regidi_evaluate` | Check an amount without creating a reservation. |
| `regidi_reserve` | Place a temporary reservation. |
| `regidi_replace_reservation` | Replace an eligible reservation using its existing operation UUID. |
| `regidi_cancel_reservation` | Cancel an eligible reservation. |
| `regidi_confirm_expense` | Report an expense incurred against a reservation. |
| `regidi_declare_expense` | Report an expense already incurred without a reservation. |

Generate a stable `operation` UUID for the purchase workflow and a separate `request` UUID for each action. Retry with the same request UUID and inputs; each call obtains a new signed nonce. Amounts are integers in the currency’s minor units. Inspect `outcome` before relying on a reservation. Expense confirmations and declarations record agent-reported costs. They do not initiate or verify payments.

## Connect a client

1. Use Node 22.14 or later on a supported Unix host. Clone the official [Regidi public examples repository](https://github.com/regidi-id/examples), check out `mcp-v0.1.0-rc.1`, enter `mcp/`, and run `npm ci --ignore-scripts`. Review the source and lockfile before granting a client access to the key.
2. Pick an existing agent and secure its local private P-256 JWK in a regular, non-symlink file owned by the server user with mode `0600`. Place it in a private directory, outside the repository and public or synchronized folders. The key is imported as non-exportable in memory. Default production origin is `https://app.regidi.com`. HTTP is accepted only for an explicitly configured loopback development endpoint.
3. Configure the MCP client's local stdio launcher with an absolute Node executable and server path. Substitute the actual public ID, current version and local key path.

```json
{
  "mcpServers": {
    "regidi": {
      "command": "/absolute/path/to/node",
      "args": ["/absolute/path/to/mcp/server.mjs"],
      "env": {
        "REGIDI_ORIGIN": "https://app.regidi.com",
        "REGIDI_AGENT_ID": "ag_00000000-0000-4000-8000-000000000000",
        "REGIDI_KEY_VERSION": "1",
        "REGIDI_KEY_FILE": "/absolute/private/path/agent-key.jwk"
      }
    }
  }
}
```

4. List tools and call `regidi_identity`. For L1, try `regidi_budget` with `{"currency":"USD"}`. To inspect an operation, add its UUID as `operation`. Interpret unavailable budget and expired reservations using the [Control contract](https://docs.regidi.com/control/).

## Trust and custody

Use one local server per agent and start it only from an MCP client you trust. The server pins the configured issuer origin, rejects redirects, binds each proof to its command or verified challenge and does not return private material. No tool accepts a key, origin, identity override, arbitrary URL or arbitrary payload to sign. The server uses no human cookies or tokens. Regidi checks the current key, workspace, permissions and applicable regional policies for every call. A revoked, suspended or outdated credential fails closed; configured clients must respect a reported retry delay. For recovery or rotation, finish the authorized Regidi flow, update the local path and version and restart the server. Stopping MCP does not revoke the credential. See the [public integration guide](https://app.regidi.com/integration/guide.md) and [Agent Login](https://app.regidi.com/agent-login.md).

The first release is distributed from GitHub with a locked dependency graph. See [SECURITY.md](SECURITY.md) for disclosures.

## Candidate holder mode

This mode uses the same holder tool catalog as Streamable HTTP. It requires a registered client in an authorized Regidi deployment. The previous section describes the independent agent mode.

Use the registered `http://127.0.0.1:<port>/<callback>` URI, a private directory on Unix and a new absolute token file path. Set `REGIDI_ORIGIN`, `REGIDI_HOLDER_CLIENT_ID`, `REGIDI_HOLDER_REDIRECT`, and `REGIDI_HOLDER_TOKEN_FILE`, then run `node holder-connect.mjs`. Open the displayed Regidi URL, sign in and authorize the client. The utility exchanges the code using PKCE and creates the file with mode 0600.

Configure the stdio host to run `node server.mjs` with only `REGIDI_ORIGIN` and `REGIDI_HOLDER_TOKEN_FILE` for holder mode. File access is restricted to its owner. Keep tokens out of messages, logs, and repositories. Use the grant's revocation endpoint or terminate the originating Regidi session when disconnecting. Expired or revoked grants require a fresh connection.

The holder tools list workspace data, prepare a specific change for browser approval, and query its status. Confirm in the originating authenticated Regidi browser. The local adapter cannot confirm a change. A deployment's plan limits and business permissions apply to both transports.

### Safe retries and agent actions

Supply a stable UUID as `idempotencyKey` when requesting a workspace change and repeat the same input if the connection is lost. The status is retained separately from the approval deadline. A renewed grant for the same holder and client can query it. For an `executing` response, check the workspace history before taking any further action.

`regidi_request_link` uses the configured L0 key to request a link for human review. For `regidi_rotate_key`, configure a separate owner-only file with `REGIDI_NEXT_KEY_FILE`. The server verifies the exact transcript and signs with both local keys. After rotation restart the MCP process with the new key and version. `regidi_control_dispatch` submits an envelope signed by the agent and the separate executor.

### Granular holder permissions

When running `regidi-mcp-holder-connect`, set `REGIDI_HOLDER_SCOPES` to the requested space-delimited scopes, for example `regidi.identity.read regidi.profile.manage`. The browser starts with every permission disabled. Omitting the variable offers a read-only selection. The legacy OAuth scope `regidi.workspace` also offers only read permissions and requires an explicit selection.

The holder can allow a subset or revoke or reduce a grant in **Developers > MCP authorizations**. The tool list reflects the effective authorization. Each write still requires a separate browser approval.
