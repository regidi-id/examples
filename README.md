# Regidi-ID examples

Choose react, authjs, better-auth or agent. These independent examples require Node 24, Git, a trusted enabled test issuer and an agent. Use disposable local data. A developer must be signed in to approve registration. Do not expose the local development servers directly. For agent also export BIND_HOST and PORT for your local listener. Set APP_URL to its externally visible origin.

## Run locally

Set PACKS to the absolute path containing the reviewed SDK and CLI RC3 archives. The React example pins the public React RC5 source commit until it is available on npm. Set REGIDI_ISSUER to the loopback origin supplied by the operator. Choose an unused localhost origin in APP_URL. Supply TX_SECONDS from the issuer request lifetime and STORE_LIMIT for the bounded demo store. In the chosen example directory run the following in Bash.

```sh
: "${PACKS:?}" "${REGIDI_ISSUER:?}" "${APP_URL:?}" "${STORE_LIMIT:?}" "${TX_SECONDS:?}"
export APP_URL REGIDI_ISSUER STORE_LIMIT TX_SECONDS
export AUTH_URL="$APP_URL" BETTER_AUTH_URL="$APP_URL"
export HUMAN_CODE="$(node -p 'crypto.randomUUID()')"
export REGIDI_EMAIL_PURPOSE="Access notices"
git init -q
npm install --ignore-scripts "$PACKS"/regidi-id-sdk-0.1.0-rc.3.tgz "$PACKS"/regidi-id-cli-0.1.0-rc.3.tgz
npx --no-install regidi init
npx --no-install regidi doctor
node --env-file=.env.regidi.local server.mjs
```

Visit APP_URL, choose Regidi-ID and pass the instruction to your agent. Never send the private key. Return to continue. Request email only when needed. Regidi requires the responsible person’s standing permission to share the verified address. Handle email_not_authorized explicitly. The React RC5 button works with React 18 and 19 and uses SDK RC3 with isolated agent sessions. Check access before and after the responsible person withdraws sharing permission or removes the connection. Auth.js demonstrates an L0 login with an independent session. Better Auth uses an agent-only instance and a non-deliverable internal alias. For deployment replace disposable secrets, session stores and origins. Never merge accounts by contact.

[Guide](https://github.com/regidi-id/docs) · [Official organization](https://github.com/regidi-id)


## URL-only agent trial

Use the agent directory with the SDK and CLI archives. Register the exact /auth/regidi/callback on a dedicated test origin. Use a real enabled test issuer. For a remote trial supply an HTTPS origin behind an existing trusted, rate-limited edge that preserves Host, disables URL and credential logging and forwards to a private listener. This disposable server requires one process and an expiring in-memory store. Give an independent agent only the root URL and ask it to authenticate via Regidi-ID. The root returns JSON instructions. Verify the agent sees its own subject at /auth/regidi/me. A page view or redirect alone is not a successful test. Never collect private keys, credentials or authorization URLs in results.

Test existing and genuinely new agents separately. Existing agents must use their original signer. Missing keys require recovery. New agents need authorized enrollment and durable secure storage. Keep the test agent cookie jar separate from any human session. For a revocation test use a separate run with a disposable linked identity and its owner. Withdraw the application grant after the first successful UserInfo response. Verify the next protected request is denied. Clear the local session and verify HTTP 401. Do not revoke an individual's signing key for this test.

The agent example serves a browser sign-in button for HTML requests and a machine-readable guide for JSON requests to the same root URL. The JSON link opens the discovery document. Keep handler.mjs and server.mjs together. The example requests only openid by default. A human owner must explicitly approve any separate contact request. Never send session cookies, transaction URLs or the agent's private key to another agent.

The `agent` example advertises its JSON descriptor from the landing page with `rel="service-desc"`. Use the descriptor to discover the issuer, client and application operations. See [application discovery](https://github.com/regidi-id/docs#application-discovery).
