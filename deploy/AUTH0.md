# Auth0 tenant setup

This doc owns Auth0 tenant setup for mcp-shell; for deploy profile selection and logical inputs, start at [deploy/README.md](./README.md).

Use your own Auth0 tenant and your own deployed mcp-shell instance.

## 1. Create the API

In Auth0, create an API / resource server.

- Name: any operator-friendly name, such as `mcp-shell-prod`.
- Identifier: exactly the value you will set as `auth0_audience` / `MCP_SHELL_AUTH_AUDIENCE`.

The Identifier must match exactly because mcp-shell loads the audience from settings and verifies the
token `aud` against it (`src/core/config/settings.ts:53-55`, `src/core/auth/jwt.ts:28-31`).

## 2. Use RS256 signing

Set the API signing algorithm to `RS256`.

mcp-shell pins JWT verification to `RS256` (`src/core/auth/jwt.ts:31`). It loads keys from
`MCP_SHELL_JWKS_URL`, or from `${issuer}.well-known/jwks.json` when that value is unset
(`src/core/config/settings.ts:56`, `src/core/auth/jwt.ts:70-78`).

## 3. Define API permissions

Add the permissions your adapter requires.

For the shipped example adapter:

- `example:read`
- `example:admin`

The example adapter declares those scopes and gates capabilities with them
(`src/adapters/example/index.ts:5`, `src/adapters/example/index.ts:17`,
`src/adapters/example/index.ts:37`, `src/adapters/example/index.ts:87`,
`src/adapters/example/index.ts:110`).

A real adapter declares its own scopes. Use that adapter's `declaredScopes`.

## 4. Match adapter scope names exactly

Every required scope must be declared by the adapter. By default, scope names must start with
`${namespace}:` (`src/core/names.ts:24-42`). Startup rejects capability scopes that are not declared
by the adapter (`src/core/capabilityRegistry.ts:63-65`).

Auth0 permission names must therefore match the adapter's declared scope strings exactly.

## 5. Create and authorize an M2M application

Create a Machine-to-Machine application in Auth0.

Authorize that application for the mcp-shell API you created, then grant it the required permissions.
For the shipped example adapter, grant:

- `example:read`
- `example:admin`

mcp-shell accepts scopes from both Auth0's `permissions` claim and the space-delimited `scope` claim
(`src/core/auth/jwt.ts:88-95`). The caller identity is read from `azp`, then `client_id`, then `sub`
(`src/core/auth/jwt.ts:98-105`).

## 6. Fill deploy inputs

Set these profile inputs in your Terraform tfvars, Helm values, or Compose `.env`:

- `auth0_issuer`: your Auth0 tenant URL with a trailing slash, such as `https://<tenant>.<region>.auth0.com/`.
- `auth0_audience`: the exact API Identifier from step 1.
- `auth0_jwks_url`: usually `https://<tenant>.<region>.auth0.com/.well-known/jwks.json`.

For how these profile inputs map to `MCP_SHELL_*` runtime env vars, see
[ENVIRONMENTS.md#logical-inputs-and-runtime-envs](./ENVIRONMENTS.md#logical-inputs-and-runtime-envs).

If `MCP_SHELL_JWKS_URL` is omitted, the app derives it as `${issuer}.well-known/jwks.json`.

## 7. Mint and test a token

Mint a client-credentials token:

```bash
curl -fsS --request POST "https://<tenant>.<region>.auth0.com/oauth/token" \
  --header 'content-type: application/json' \
  --data '{
    "client_id": "<m2m-client-id>",
    "client_secret": "<m2m-client-secret>",
    "audience": "<auth0_audience>",
    "grant_type": "client_credentials",
    "scope": "example:read example:admin"
  }'
```

Export the returned access token:

```bash
export TOKEN='<access_token>'
export MCP_SHELL_BASE_URL='https://<hostname>'
```

Confirm an unauthenticated MCP request returns a bearer challenge:

```bash
curl -i "${MCP_SHELL_BASE_URL}/mcp"
```

Expect a `WWW-Authenticate` bearer challenge. mcp-shell emits that challenge from the MCP protected
resource metadata route (`src/core/auth/discovery.ts:26-28`, `src/core/auth/jwt.ts:61-67`).

Confirm an authenticated `tools/list` request succeeds:

```bash
curl -fsS -N --request POST "${MCP_SHELL_BASE_URL}/mcp" \
  --header "Authorization: Bearer ${TOKEN}" \
  --header 'accept: application/json, text/event-stream' \
  --header 'content-type: application/json' \
  --data '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

The response should show only capabilities allowed by the token scopes.

## Troubleshooting

- `401` with a bearer challenge: missing token, malformed token, expired token, wrong issuer, or
  unverifiable signature.
- `403` or an empty capability list: the token is valid, but it lacks the required scope / permission.
- Audience mismatch: the Auth0 API Identifier does not exactly equal `MCP_SHELL_AUTH_AUDIENCE`.
