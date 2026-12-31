# Regidi MCP

Release candidate 0.1.0-rc.1. This local stdio server exposes the Regidi public protocol to a compatible MCP client. Use the same Regidi-ID and current P-256 credential that the agent uses with the direct API. The first candidate supports:

| Tool | Use |
| --- | --- |
| `regidi_identity` | Verify the configured agent by proving possession of its current key. Returns Regidi-ID, level, version and active state. |
| `regidi_budget` | Read the configured L1 agent's budget in an ISO 4217 currency. Pass `operation` to look up an existing reservation. Amounts are in minor units and deadlines are Unix milliseconds. |

This candidate exposes read operations only. Registration, recovery, Agent Login and spending mutations continue through the existing protocol and responsible-person workflows. A budget summary gives no spending grant. L0 agents can verify their identity; Control requires authorized L1. Availability also depends on the issuer enabling the corresponding interface.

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

4. List tools and call `regidi_identity`. For L1, try `regidi_budget` with `{"currency":"USD"}`. To inspect an operation, add its UUID as `operation`. Interpret unavailable budget and expired reservations using the [Control contract](https://github.com/regidi-id/docs/blob/main/control.md).

## Trust and custody

Use one local server per agent and start it only from an MCP client you trust. The server pins the configured issuer origin, rejects redirects, binds each proof to its command or verified challenge and does not return private material. No tool accepts a key, origin, identity override, arbitrary URL or arbitrary payload to sign. The server uses no human cookies or tokens. Regidi checks the current key, workspace, permissions and applicable regional policies for every call. A revoked, suspended or outdated credential fails closed; configured clients must respect a reported retry delay. For recovery or rotation, finish the authorized Regidi flow, update the local path and version and restart the server. Stopping MCP does not revoke the credential. See the [public integration guide](https://app.regidi.com/integration/guide.md) and [Agent Login](https://app.regidi.com/agent-login.md).

The first release is distributed from GitHub with a locked dependency graph. See [SECURITY.md](SECURITY.md) for disclosures.
