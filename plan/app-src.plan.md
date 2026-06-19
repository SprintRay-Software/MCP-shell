# Lane 1 - App Source File Plan

Scope: `src/` only. No tests, package/tooling, CI, Docker, or Terraform files.

Status basis:
- CONFIRMED: `mcp-shell` has no existing `src/`; this is a fresh source tree.
- CONFIRMED: `finance-mcp-v3/src` reference LOC is 516 total; useful code is app/server/auth/config/health/tool result shape, not business logic.
- CONFIRMED: clean-break constraints require no source/module strings tied to the old service, pure `MCP_SHELL_*` env, adapter-derived scopes, and no static manifest (`SYNTHESIS.md:77-94`, `SYNTHESIS.md:134-151`).
- CONFIRMED: filtered `*/list` must use low-level `mcp.server.setRequestHandler(...)`; high-level `enabled` is global mutable state and not request-safe (`review/laneD-sdk-verification.report.md:109-147`, `review/laneD-sdk-verification.report.md:248-260`).
- ASSUMPTION: Phase 1 does not derive public names as `${namespace}_${localName}`. Capability `name` is already the public MCP name and must pass namespace-prefix validation. Name derivation remains Phase 2 per `SYNTHESIS.md:83-84`.
- ASSUMPTION: `declaredScopes` is required on `GovernedAdapter` so the "undeclared-scope fails startup" gate is enforceable without a second manifest.

## Folder Tree

```text
src/
  app.ts
  server.ts
  adapters/
    example/
      index.ts
      store.ts
  core/
    index.ts
    types.ts
    names.ts
    authorization.ts
    capabilityRegistry.ts
    runtime.ts
    requestContext.ts
    audit.ts
    requestId.ts
    toolResult.ts
    manifest.ts
    health.ts
    auth/
      discovery.ts
      jwt.ts
      principal.ts
    config/
      env.ts
      settings.ts
    handlers/
      listHandlers.ts
      toolHandler.ts
      resourceHandler.ts
      promptHandler.ts
```

## `src/core/`

| File | Purpose (1-2 lines) | Key contents/exports | LOC est | Kind |
|---|---|---|---:|---|
| `src/core/types.ts` | Public shell contract for adapters, capabilities, authz requirements, principals, and request context. | `CapabilityKind`, `ScopeRequirement`, `GovernedPrincipal`, `GovernedAdapterContext`, `GovernedAdapter { id, namespace, version, declaredScopes, scopePrefix?, tools, resources, resourceTemplates?, prompts, ready? }`, tool/resource/template/prompt capability types using SDK result/schema types. | 130 | net-new, CONFIRMED by contract corrections in `SYNTHESIS.md:18-23`, type model in `review/laneB-core-specs.report.md:22-163`, SDK callback/result shapes in `review/laneD-sdk-verification.report.md:39-58` and `:96-103` |
| `src/core/names.ts` | Namespace and scope ownership helpers. Keeps name/scope policy out of the registry loop. | `assertValidAdapterIdentity(adapter)`, `capabilityNamePrefix(namespace)`, `defaultScopePrefix(namespace)`, `assertNamespaceOwnedCapabilityName(name, namespace, kind)`, `assertNamespaceOwnedScope(scope, adapter)`. No Phase 2 public-name derivation. | 35 | net-new, CONFIRMED by namespace/scope risks and fixes in `review/laneA-architecture.report.md:31-42`, `:154-156` |
| `src/core/authorization.ts` | Deny-by-default exact scope evaluation. | `AuthorizationDecision`, `satisfiesScopes(scopes, requirement)`, `evaluateScopes(scopes, requirement)`, `explainDenial(scopes, requirement)`; empty/missing requirements deny; `allOf` and `anyOf` both apply when present. | 75 | net-new, CONFIRMED by `SYNTHESIS.md:18-21` and `review/laneB-core-specs.report.md:165-216` |
| `src/core/capabilityRegistry.ts` | Startup validation and normalized capability indexes used by runtime/list/discovery. | `CapabilityRegistry`, `RegisteredResourceTemplateCapability`, `VisibleCapabilities`, `validateAdapter`, `createCapabilityRegistry`, `visibleCapabilities`, `capabilityScopes`, `requirementScopes`; validates duplicate names/URIs, missing handlers, invalid templates, empty requirements, undeclared scopes, namespace-prefixed public names, and scope-prefix ownership. | 130 | net-new, CONFIRMED by `review/laneB-core-specs.report.md:218-296`; UPDATED with namespace/scope ownership from `SYNTHESIS.md:83-84` |
| `src/core/runtime.ts` | Small assembly layer for the governed MCP runtime. | `GovernedMcpRuntime { mcp, transport, registry }`, `createGovernedMcpRuntime(adapter, settings)`: validate registry, create `McpServer`, `registerCapabilities`, install split handlers, create `StreamableHTTPTransport({ strictAcceptHeader })`. | 55 | adapt-from-ref rewrite of `finance-mcp-v3/src/mcp/runtime.ts:16-31`; corrected by low-level SDK requirement in `review/laneD-sdk-verification.report.md:109-147` |
| `src/core/requestContext.ts` | Converts SDK request extras into governed adapter context. | `contextFromExtra(adapter, extra)`, `requestIdFromExtra(extra)`, `headerValue(extra, name)`, `scopesFromContext(ctx)`; uses `principalFromAuthInfo`, `extra.signal`, `extra.authInfo`, `extra.requestId`, and `x-request-id` when present. | 55 | net-new, CONFIRMED by AuthInfo/requestId/signal propagation in `review/laneD-sdk-verification.report.md:182-221` |
| `src/core/audit.ts` | Structured stdout audit records with safe redaction. | `AuditDecision`, `AuditEventInput`, `AuditRecord`, `auditEvent`, `auditRecord`, `redactValue`; redacts authorization/cookie/token/secret/password/api key fields, caps depth, never throws. | 95 | net-new, CONFIRMED by audit spec in `review/laneB-core-specs.report.md:298-364` and acceptance gate in `SYNTHESIS.md:147-151` |
| `src/core/requestId.ts` | Tiny fallback request/audit id helper. | `newRequestId()` via `node:crypto` `randomUUID()`. | 8 | net-new, CONFIRMED by `review/laneB-core-specs.report.md:366-390` |
| `src/core/toolResult.ts` | Normalizes arbitrary adapter tool returns to MCP tool results. | `ShellToolResult`, `toToolResult(value)`, `errorResult(code, message)`, `isCallToolResult(value)`; preserves existing `CallToolResult`, JSON-stringifies plain values, handles circular values. | 35 | adapt-from-ref from `finance-mcp-v3/src/mcp/toolResult.ts:1-11`; expanded per `review/laneB-core-specs.report.md:392-433` |
| `src/core/manifest.ts` | Adapter-derived OAuth scope read model. | `launchedScopes(adapterOrRegistry)`, `scopesFromRequirement(requirement)`; stable sorted unique scopes from validated adapter capability requirements; no filesystem JSON. | 35 | net-new replacing static manifest loader `finance-mcp-v3/src/config/toolsManifest.ts:1-20`; required by `SYNTHESIS.md:20-23` |
| `src/core/health.ts` | Health/readiness route factory with injected readiness. | `HealthInfo`, `ReadyInfo`, `ReadinessCheck`, `healthInfo(settings)`, `uptimeSeconds(now?)`, `readinessInfo(settings, ready?)`, `healthRoutes(settings, ready?)`; `/health` never calls readiness; `/ready` returns 503 on rejected readiness. | 55 | adapt-from-ref from `finance-mcp-v3/src/health.ts:3-31`; updated to avoid process env reads and adapter imports |
| `src/core/index.ts` | Public barrel for package consumers. | Re-export public types, authz helpers, registry/manifest helpers, runtime factory/type, settings/env, health primitives, auth helpers, and tool result helpers. Do not export handler internals. | 35 | net-new, CONFIRMED by standalone package boundary in `SYNTHESIS.md:91-94` |

## `src/core/handlers/`

| File | Purpose (1-2 lines) | Key contents/exports | LOC est | Kind |
|---|---|---|---:|---|
| `src/core/handlers/listHandlers.ts` | Low-level filtered `tools/list`, `resources/list`, `resources/templates/list`, and `prompts/list`. | `installListHandlers(mcp, registry)` plus definition mappers: `toToolDefinition`, `toResourceDefinition`, `toResourceTemplateDefinition`, `toPromptDefinition`; uses `visibleCapabilities` and current request context; template `list()` failures become MCP internal errors. | 100 | net-new split from projected runtime; REQUIRED by `review/laneD-sdk-verification.report.md:109-147`, `review/laneB-core-specs.report.md:623-628` |
| `src/core/handlers/toolHandler.ts` | Low-level `tools/call` dispatch with scope gate, schema parse, and audit. | `installToolHandler(mcp, registry)`; unknown tool throws invalid params, under-scoped call returns `errorResult('forbidden', 'Forbidden')`, authorized calls parse input schema and pass `GovernedAdapterContext` to handler. | 95 | net-new split from projected runtime; adapts the old single-tool dispatch shape from `finance-mcp-v3/src/mcp/runtime.ts:22-29`; SDK call-time extra confirmed at `review/laneD-sdk-verification.report.md:39-58` |
| `src/core/handlers/resourceHandler.ts` | Low-level `resources/read` dispatch for fixed resources and templates. | `installResourceHandlers(mcp, registry)`; matches fixed URI first, then compiled `UriTemplate`; gates read before adapter handler; under-scoped and unknown reads use the same not-found/invalid-params style; template reads are always gated. | 115 | net-new split from projected runtime; REQUIRED by template/read caveats in `review/laneD-sdk-verification.report.md:149-180` |
| `src/core/handlers/promptHandler.ts` | Low-level `prompts/get` dispatch with scope gate, arg schema parse, and audit. | `installPromptHandler(mcp, registry)`; unknown/under-scoped prompts throw not-found/invalid-params style errors; authorized calls validate `argsSchema` and return adapter `GetPromptResult`. | 85 | net-new split from projected runtime; SDK prompt shapes confirmed at `review/laneD-sdk-verification.report.md:82-103` |

## `src/core/auth/`

| File | Purpose (1-2 lines) | Key contents/exports | LOC est | Kind |
|---|---|---|---:|---|
| `src/core/auth/principal.ts` | Converts SDK `AuthInfo` to shell principal. | `principalFromAuthInfo(authInfo)`; prefers `claims.sub`, falls back to `clientId`, maps `authInfo.scopes` to `ReadonlySet<string>` named `scopes`. | 36 | adapt-from-ref from `finance-mcp-v3/src/auth/principal.ts:9-23`; renamed per `review/laneB-core-specs.report.md:660-697` |
| `src/core/auth/jwt.ts` | Auth0 RS256 JWT verifier and Hono bearer middleware. | `JwtVerifier`, `AuthVariables`, `AuthEnv`, `verifyAuth0AccessToken`, `authMiddleware`; verifies issuer/audience/RS256, merges `permissions` and `scope`, sets Hono `auth` and `principal`, returns MCP bearer challenge on failure. | 112 | adapt-from-ref from `finance-mcp-v3/src/auth/jwt.ts:27-72`, `:91-110`; import paths and principal field names neutralized |
| `src/core/auth/discovery.ts` | OAuth authorization-server metadata and MCP protected-resource routes. | `OidcMetadata`, `DiscoveryOptions { fetchOidc?, scopesSupported }`, `protectedResourceMetadataUrl`, `mcpResourceUrl`, `mcpBearerChallenge`, `discoveryRoutes`; uses `settings.resourceName` and injected scopes, not a manifest file. | 110 | adapt-from-ref from `finance-mcp-v3/src/auth/discovery.ts:17-30`, `:33-77`, `:80-104`; removes static manifest import at `finance-mcp-v3/src/auth/discovery.ts:5` |

## `src/core/config/`

| File | Purpose (1-2 lines) | Key contents/exports | LOC est | Kind |
|---|---|---|---:|---|
| `src/core/config/env.ts` | Primitive env parsing helpers. | `EnvSource`, `requiredString`, `optionalString`, `bool`, `int`; blank optional values use defaults; invalid ints throw. | 41 | adapt-from-ref as-is from `finance-mcp-v3/src/config/env.ts:1-41` |
| `src/core/config/settings.ts` | Loads shell settings from neutral env only. | `Settings` with `serviceName`, `resourceName`, `environment`, `version`, `publicBaseUrl`, `mcpPath`, `authIssuer`, `authAudience`, `jwksUrl`, `auth0OpenidConfigurationUrl`, `requireAuth`, `strictAcceptHeader`, `bindHost`, `port`; `loadSettings(env)` uses only `MCP_SHELL_*` plus generic `PORT`/`HOST`/`ENV`; no old-service fallback. | 85 | adapt-from-ref normalization from `finance-mcp-v3/src/config/settings.ts:22-69`; UPDATED by clean-break rule in `SYNTHESIS.md:134-139` |

## `src/adapters/example/`

| File | Purpose (1-2 lines) | Key contents/exports | LOC est | Kind |
|---|---|---|---:|---|
| `src/adapters/example/store.ts` | Tiny in-memory dependency proving adapter readiness without business logic. | `ExampleStore`, `createExampleStore()`, `ready()`, `status()`, optional test-only readiness toggle; no timers, network, or persistence. | 35 | net-new, justified by lifecycle seam risk in `review/laneA-architecture.report.md:31-33`, `:124-133` |
| `src/adapters/example/index.ts` | Full-surface governed adapter fixture. | `createExampleAdapter(store?)`, `exampleAdapter`; adapter has `id: 'example'`, `namespace: 'example'`, `version`, `declaredScopes`, `ready`, one scoped tool `example_ping`, one fixed resource `example_status`, one scoped resource template `example_item`, and one prompt `example_summary`. | 95 | net-new, updates Lane B example at `review/laneB-core-specs.report.md:1035-1171` with namespace, declared scopes, template coverage, and store-backed readiness |

## Boot Files

| File | Purpose (1-2 lines) | Key contents/exports | LOC est | Kind |
|---|---|---|---:|---|
| `src/app.ts` | Side-effect-free Hono app composition root. Only source file that imports the concrete example adapter. | `AppDeps { verifier?, adapter?, fetchOidc? }`, `createApp(settings?, deps?)`; resolves settings, adapter, runtime, health readiness, adapter-derived discovery scopes, auth middleware, and MCP route. Connects runtime once before `transport.handleRequest(c)`. | 58 | adapt-from-ref from `finance-mcp-v3/src/app.ts:8-31`; updated for adapter injection and derived scopes per `review/laneB-core-specs.report.md:947-1005` |
| `src/server.ts` | Process entrypoint. | Loads settings, creates app, starts `@hono/node-server`, logs non-secret `server_start`. No listener is started by imports outside this file. | 14 | adapt-from-ref from `finance-mcp-v3/src/server.ts:1-13` |

## Split Decisions

- `src/core/runtime.ts`: SPLIT. Lane B projected one ~235 LOC file with list handlers, call/read/get handlers, context building, schema parsing, and audit wrapping (`review/laneB-core-specs.report.md:495-656`). The plan splits it into assembly plus `handlers/listHandlers.ts`, `handlers/toolHandler.ts`, `handlers/resourceHandler.ts`, `handlers/promptHandler.ts`, and `requestContext.ts`. This keeps SDK protocol handling cohesive by MCP method family and avoids a load-bearing mega-file.
- `src/core/names.ts`: ADD. Namespace derivation is deferred, but namespace and scope-prefix validation are Phase 1. A small helper file keeps those rules directly testable and keeps `capabilityRegistry.ts` under the soft ceiling.
- `src/core/requestId.ts`: KEEP as a tiny helper because the user explicitly named it and it remains reusable outside SDK request context construction.
- `src/adapters/example/store.ts`: ADD. The example adapter is the acceptance fixture, not a toy; a fake store proves `/ready` and handler dependency closure without leaking adapter internals into core.
- No planned source file exceeds 150 LOC. If `resourceHandler.ts` or `capabilityRegistry.ts` crosses 150 during implementation, split by fixed-resource vs template-resource logic, or validation vs visibility logic respectively.

## Imports And Dependency Notes

- Direction invariant: `src/core/**` never imports `src/adapters/**`. `src/app.ts` is the composition root and the only planned file importing `src/adapters/example/index.ts`.
- `types.ts`: type-only imports from `@modelcontextprotocol/sdk/server/auth/types.js`, `@modelcontextprotocol/sdk/types.js`, `@modelcontextprotocol/sdk/server/zod-compat.js`, and `@modelcontextprotocol/sdk/shared/uriTemplate.js`.
- `names.ts`: imports only `GovernedAdapter`/`CapabilityKind` types from `./types.js`.
- `authorization.ts`: imports only `ScopeRequirement` type from `./types.js`.
- `capabilityRegistry.ts`: imports `UriTemplate`, `satisfiesScopes`, `names.ts` validators, and core types. It does not import runtime or handlers.
- `runtime.ts`: imports `StreamableHTTPTransport`, `McpServer`, `Settings`, `createCapabilityRegistry`, and handler installers. It does not call high-level `registerTool`, `registerResource`, or `registerPrompt` for governed capabilities.
- `handlers/listHandlers.ts`: imports low-level list schemas/result types from SDK, `CapabilityRegistry`/`visibleCapabilities`, `contextFromExtra`, and core capability types.
- `handlers/toolHandler.ts`: imports `CallToolRequestSchema`, `McpError`/`ErrorCode`, SDK zod helpers, `auditEvent`, `evaluateScopes`, `contextFromExtra`, `errorResult`/`toToolResult`, and registry/tool types.
- `handlers/resourceHandler.ts`: imports `ReadResourceRequestSchema`, `McpError`/`ErrorCode`, `auditEvent`, `evaluateScopes`, `contextFromExtra`, and registry/resource/template types.
- `handlers/promptHandler.ts`: imports `GetPromptRequestSchema`, `McpError`/`ErrorCode`, SDK zod helpers, `auditEvent`, `evaluateScopes`, `contextFromExtra`, and registry/prompt types.
- `requestContext.ts`: imports SDK `RequestHandlerExtra`, `principalFromAuthInfo`, `newRequestId`, and adapter/context types.
- `audit.ts`: imports only core capability/principal/scope types; it writes JSON lines to `process.stdout.write`.
- `requestId.ts`: imports `randomUUID` from `node:crypto`.
- `toolResult.ts`: type-only imports `CallToolResult` and `TextContent` from SDK.
- `manifest.ts`: imports `GovernedAdapter`, `CapabilityRegistry`, and `ScopeRequirement` types; no filesystem reads.
- `health.ts`: imports `Hono` and `Settings`; accepts a readiness function rather than importing adapters.
- `auth/principal.ts`: imports SDK `AuthInfo` type and `GovernedPrincipal`.
- `auth/jwt.ts`: imports `bearerAuth`, `jose`, Hono middleware types, `Settings`, `mcpBearerChallenge`, and `principalFromAuthInfo`.
- `auth/discovery.ts`: imports `simpleMcpAuthRouter`, SDK `OAuthMetadata` type, `Hono`, and `Settings`; takes scopes as an argument.
- `config/env.ts`: imports nothing.
- `config/settings.ts`: imports env helpers only; reads `MCP_SHELL_*` keys and generic process keys, never old-service keys.
- `core/index.ts`: re-exports public core APIs only; no side effects.
- `adapters/example/store.ts`: imports nothing.
- `adapters/example/index.ts`: imports `zod`, `GovernedAdapter`, and `ExampleStore` helpers. It imports no core runtime/auth modules.
- `app.ts`: imports Hono, `exampleAdapter`, core auth/discovery/config/health/manifest/runtime/types.
- `server.ts`: imports `serve`, `createApp`, and `loadSettings`.

## Totals

| Scope | Files | LOC est |
|---|---:|---:|
| `src/core/` root files | 12 | 783 |
| `src/core/handlers/` | 4 | 395 |
| `src/core/auth/` | 3 | 258 |
| `src/core/config/` | 2 | 126 |
| `src/adapters/example/` | 2 | 130 |
| Boot files | 2 | 72 |
| Total | 25 | 1,764 |

## Verification Status

- CONFIRMED: Reference code LOC and shape were read directly: `app.ts` 32 LOC, `server.ts` 13, `auth/jwt.ts` 110, `auth/discovery.ts` 104, `auth/principal.ts` 28, `config/env.ts` 41, `config/settings.ts` 69, `health.ts` 31, `mcp/runtime.ts` 32, `mcp/toolResult.ts` 11.
- CONFIRMED: Runtime low-level handler plan follows SDK verification: `McpServer.server` and `Server.setRequestHandler` are public, while high-level list handlers are unfiltered and `enabled` is global (`review/laneD-sdk-verification.report.md:115-143`).
- CONFIRMED: AuthInfo reaches handlers only if app middleware sets Hono `auth`; source plan preserves that by keeping JWT middleware before MCP route (`review/laneD-sdk-verification.report.md:182-202`, `finance-mcp-v3/src/auth/jwt.ts:48-60`, `finance-mcp-v3/src/app.ts:22-29`).
- CONFIRMED: Adapter-derived discovery fixes the existing static-manifest drift (`finance-mcp-v3/src/config/toolsManifest.ts:1-20`, `finance-mcp-v3/src/auth/discovery.ts:37-44`, `SYNTHESIS.md:18-23`).
- ASSUMPTION: `declaredScopes` plus namespace-derived default prefix is the Phase 1 scope ownership mechanism. This is stricter than Lane B and implements Lane A's startup-failure requirement without adding a separate policy engine.
- ASSUMPTION: Source defaults use local neutral values (`http://localhost:8000`, `https://mcp-shell.local`) and deployment supplies real Auth0/Auth audience values via `MCP_SHELL_*` env.
