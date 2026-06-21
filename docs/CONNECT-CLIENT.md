# Hosted MCP client connection

Use this after deploying mcp-shell to connect a hosted MCP client, such as claude.ai web
or mobile, through interactive browser OAuth authorization-code + PKCE.

Auth0 tenant, API, and permission setup live in [deploy/AUTH0.md](../deploy/AUTH0.md).
Deploy input names and env mapping live in
[deploy/ENVIRONMENTS.md](../deploy/ENVIRONMENTS.md#logical-inputs-and-runtime-envs).

## What hosted clients need

Hosted clients do not use the Machine-to-Machine smoke-test flow in `deploy/AUTH0.md`.
They discover the OAuth surface, dynamically register their own client, then send the user
through the browser authorization flow.

mcp-shell publishes:

- `/.well-known/oauth-authorization-server`, backed by Auth0 OIDC metadata
  (`src/core/auth/discovery.ts:33-35`, `src/core/auth/discovery.ts:58-75`).
- MCP protected-resource metadata for the configured MCP resource URL
  (`src/core/auth/discovery.ts:17-24`, `src/core/auth/discovery.ts:37-49`).
- `response_types_supported: ['code']`, `code_challenge_methods_supported: ['S256']`,
  and authorization-code / refresh-token grants (`src/core/auth/discovery.ts:67-69`).

The critical hosted-client requirement is Dynamic Client Registration (DCR). claude.ai
registers a client dynamically; it does not reuse a pre-shared `client_id`.

## Auth0 make-or-break step

Enable Auth0's OIDC Dynamic Application Registration / Dynamic Client Registration for
the tenant, and allow or promote the adapter scopes the hosted client may request. Use
the named Auth0 setting, not a one-off static application.

Auth0 must include `registration_endpoint` in its
`/.well-known/openid-configuration` response. mcp-shell only passes that field through
when Auth0 publishes it as a string; it does not synthesize a registration endpoint
(`src/core/auth/discovery.ts:64`, `src/core/auth/discovery.ts:94-97`).

If `registration_endpoint` is absent, hosted-client connection fails during registration
even when M2M token minting and scoped `tools/list` smoke tests work.

## Connector URL

Use the MCP resource URL:

```text
${public_base_url}${mcp_path}
```

`public_base_url` is the deploy input normally set to `https://<hostname>`
(`deploy/README.md:31`). Unless you explicitly set `MCP_SHELL_MCP_PATH`, `mcp_path`
defaults to `/mcp` (`src/core/config/settings.ts:7-8`,
`src/core/config/settings.ts:49-50`). The shell builds the resource URL from
`publicBaseUrl` plus `mcpPath` (`src/core/auth/discovery.ts:22-24`).

```text
public_base_url=https://mcp.example.com
mcp_path=/mcp
connector URL=https://mcp.example.com/mcp
```

## Flow

1. Add a connector in claude.ai using the connector URL.
2. The hosted client discovers the protected resource and authorization server metadata.
3. The hosted client uses DCR against Auth0's `registration_endpoint`.
4. The browser redirects the user to Auth0 login and consent.
5. Auth0 issues a token for the configured audience and granted scopes.
6. The hosted client calls `/mcp`; visible tools, resources, and prompts are filtered by
   token scopes (`src/core/capabilityRegistry.ts:71-83`,
   `src/core/capabilityRegistry.ts:184-191`).

## Mobile

claude.ai mobile uses the same hosted-client flow. Nothing server-side changes; use the
same connector URL and Auth0 DCR setup.

## Verify

Set the deployed base URL, not the `/mcp` path:

```bash
export MCP_SHELL_BASE_URL='https://mcp.example.com'
curl -fsS "${MCP_SHELL_BASE_URL}/.well-known/oauth-authorization-server"
```

Confirm the response contains:

- `registration_endpoint`
- `authorization_endpoint`
- `token_endpoint`
- `response_types_supported` with `code`
- `code_challenge_methods_supported` with `S256`

Then connect from claude.ai with:

```text
https://mcp.example.com/mcp
```

## Troubleshooting

- Missing `registration_endpoint`: DCR is not enabled or scopes are not allowed/promoted
  in Auth0. Fix Auth0 DCR, then re-check discovery.
- `401`, `403`, or audience failures after registration: use
  [deploy/AUTH0.md#troubleshooting](../deploy/AUTH0.md#troubleshooting).
- Wrong connector URL: use `${public_base_url}${mcp_path}`. Do not paste only the base
  URL unless the MCP path is `/`.
