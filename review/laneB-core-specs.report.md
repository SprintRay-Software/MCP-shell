# Lane B - Core/App File Specs

Scope: Group A app core plus Group B example adapter only. Infra/CI is intentionally out of scope.

Status legend:
- CONFIRMED: verified against checked-in code or exact locked package tarballs.
- RISK: buildable path exists, but it contradicts part of the proposed plan or could not be verified from an installed `node_modules` tree.

## Verified Baseline

- CONFIRMED: `finance-mcp-v3` has the current app factory in `src/app.ts`, constructing one runtime once and mounting health, discovery, auth, and MCP routes. `createApp()` is side-effect-free and only `server.ts` starts the listener (`finance-mcp-v3/src/app.ts:8-31`, `finance-mcp-v3/src/server.ts:5-13`).
- CONFIRMED: current runtime registers only `finance_ping` inline through `McpServer.registerTool()` (`finance-mcp-v3/src/mcp/runtime.ts:16-31`).
- CONFIRMED: current discovery scopes come from `config/tools_manifest.json`, loaded synchronously at module import by `toolsManifest.ts`; that JSON advertises 11 tools/scopes while runtime exposes only one tool (`finance-mcp-v3/src/config/toolsManifest.ts:1-20`, `finance-mcp-v3/config/tools_manifest.json:3-15`).
- CONFIRMED: local `finance-mcp-v3/node_modules` is absent, so SDK APIs were verified by downloading exact locked tarballs to `/private/tmp` from package versions pinned in `package-lock.json`: `@hono/mcp@0.3.0` and `@modelcontextprotocol/sdk@1.29.0` (`finance-mcp-v3/package-lock.json:10-18`, `finance-mcp-v3/package-lock.json:646-655`, `finance-mcp-v3/package-lock.json:746-749`).
- CONFIRMED: `@hono/mcp` `StreamableHTTPTransport.handleRequest(ctx)` reads `ctx.get("auth")` and passes it to the SDK as message `authInfo` (`/private/tmp/mcp-shell-sdk-inspect/hono-mcp/dist/index.js:219-220`, `/private/tmp/mcp-shell-sdk-inspect/hono-mcp/dist/index.js:278-280`).
- CONFIRMED: SDK `RequestHandlerExtra` carries `signal`, `authInfo`, `sessionId`, `_meta`, `requestId`, and `requestInfo` (`/private/tmp/mcp-shell-sdk-inspect/sdk/dist/esm/shared/protocol.d.ts:171-201`). The protocol builds handler `extra.authInfo`, `extra.requestId`, and `extra.requestInfo` from transport metadata (`/private/tmp/mcp-shell-sdk-inspect/sdk/dist/esm/shared/protocol.js:349-351`).
- CONFIRMED: high-level `McpServer.registerTool/registerResource/registerPrompt` exist (`/private/tmp/mcp-shell-sdk-inspect/sdk/dist/esm/server/mcp.d.ts:148-185`), but the high-level implementation installs unfiltered list/call/read/get handlers over private registries (`/private/tmp/mcp-shell-sdk-inspect/sdk/dist/esm/server/mcp.js:56-100`, `/private/tmp/mcp-shell-sdk-inspect/sdk/dist/esm/server/mcp.js:332-390`, `/private/tmp/mcp-shell-sdk-inspect/sdk/dist/esm/server/mcp.js:400-432`).
- RISK: the plan phrase "register each capability wrapped with authz+audit -> install FILTERED list handlers" is not clean if it means using high-level `register*`; the buildable spec below uses low-level `mcp.server.setRequestHandler()` and returns SDK result shapes directly.

## Core Type Model

### `src/core/types.ts`

Purpose: Shared adapter contract and capability metadata types; no runtime logic.

Imports:

```ts
import type { AuthInfo } from '@modelcontextprotocol/sdk/server/auth/types.js'
import type {
  CallToolResult,
  GetPromptResult,
  PromptArgument,
  ReadResourceResult,
  Resource,
  ToolAnnotations,
} from '@modelcontextprotocol/sdk/types.js'
import type { AnySchema, SchemaOutput, ShapeOutput, ZodRawShapeCompat } from '@modelcontextprotocol/sdk/server/zod-compat.js'
import type { Variables } from '@modelcontextprotocol/sdk/shared/uriTemplate.js'
```

Exact exported API:

```ts
export type CapabilityKind = 'tool' | 'resource' | 'resourceTemplate' | 'prompt'

export interface ScopeRequirement {
  anyOf?: readonly string[]
  allOf?: readonly string[]
}

export interface GovernedPrincipal {
  subject: string
  clientId?: string
  scopes: ReadonlySet<string>
}

export interface GovernedAdapterContext {
  principal: GovernedPrincipal | null
  authInfo?: AuthInfo
  requestId: string
  signal: AbortSignal
}

export type Awaitable<T> = T | Promise<T>

export type ToolHandlerArgs<InputArgs> =
  InputArgs extends ZodRawShapeCompat
    ? ShapeOutput<InputArgs>
    : InputArgs extends AnySchema
      ? SchemaOutput<InputArgs>
      : undefined

export type GovernedToolHandler<InputArgs = undefined> =
  (args: ToolHandlerArgs<InputArgs>, ctx: GovernedAdapterContext) => Awaitable<unknown | CallToolResult>

export interface ToolCapability<
  InputArgs extends undefined | ZodRawShapeCompat | AnySchema = undefined,
  OutputArgs extends undefined | ZodRawShapeCompat | AnySchema = undefined,
> {
  kind?: 'tool'
  name: string
  title?: string
  description?: string
  requiredScopes: ScopeRequirement
  inputSchema?: InputArgs
  outputSchema?: OutputArgs
  annotations?: ToolAnnotations
  _meta?: Record<string, unknown>
  handler: GovernedToolHandler<InputArgs>
}

export type AnyToolCapability = ToolCapability<
  undefined | ZodRawShapeCompat | AnySchema,
  undefined | ZodRawShapeCompat | AnySchema
>

export interface ResourceCapability {
  kind?: 'resource'
  name: string
  uri: string
  title?: string
  description?: string
  mimeType?: string
  size?: number
  requiredScopes: ScopeRequirement
  read: (uri: URL, ctx: GovernedAdapterContext) => Awaitable<ReadResourceResult>
}

export interface ResourceTemplateCapability {
  kind?: 'resourceTemplate'
  name: string
  uriTemplate: string
  title?: string
  description?: string
  mimeType?: string
  requiredScopes: ScopeRequirement
  list?: (ctx: GovernedAdapterContext) => Awaitable<{ resources: Resource[] }>
  read: (uri: URL, variables: Variables, ctx: GovernedAdapterContext) => Awaitable<ReadResourceResult>
}

export interface PromptCapability<Args extends undefined | ZodRawShapeCompat = undefined> {
  kind?: 'prompt'
  name: string
  title?: string
  description?: string
  requiredScopes: ScopeRequirement
  arguments?: PromptArgument[]
  argsSchema?: Args
  get: (args: Args extends ZodRawShapeCompat ? ShapeOutput<Args> : undefined, ctx: GovernedAdapterContext) => Awaitable<GetPromptResult>
}

export type AnyPromptCapability = PromptCapability<undefined | ZodRawShapeCompat>

export interface GovernedAdapter {
  id: string
  name: string
  version: string
  instructions?: string
  tools: readonly AnyToolCapability[]
  resources: readonly ResourceCapability[]
  resourceTemplates?: readonly ResourceTemplateCapability[]
  prompts: readonly AnyPromptCapability[]
  ready?: () => Awaitable<void>
}

export type GovernedCapability =
  | AnyToolCapability
  | ResourceCapability
  | ResourceTemplateCapability
  | AnyPromptCapability
```

Key internal functions: none.

Error/edge cases: none at runtime; validation lives in `capabilityRegistry.ts`.

Test file and assertions: `test/core/types.test.ts` should compile an example `GovernedAdapter` with a zod tool schema, a fixed resource, a template resource, and a prompt. Use `expectTypeOf` or a no-op typed fixture; no runtime assertions needed.

Realistic LOC: 115-135.

Notes:
- RISK: this file needs type-only SDK imports despite the plan saying "imports nothing"; copying SDK result shapes manually would drift. The SDK wildcard export permits these internal helper imports (`/private/tmp/mcp-shell-sdk-inspect/sdk/package.json:21-67`).

### `src/core/authorization.ts`

Purpose: Scope requirement evaluation with explicit deny-by-default semantics.

Imports:

```ts
import type { ScopeRequirement } from './types.js'
```

Exact exported API:

```ts
export interface AuthorizationDecision {
  allowed: boolean
  missingAllOf: string[]
  missingAnyOf: string[]
  reason?: string
}

export function satisfiesScopes(scopes: ReadonlySet<string>, requirement: ScopeRequirement): boolean
export function evaluateScopes(scopes: ReadonlySet<string>, requirement: ScopeRequirement): AuthorizationDecision
export function explainDenial(scopes: ReadonlySet<string>, requirement: ScopeRequirement): string
```

Key internal functions:

```ts
function unique(values: readonly string[] | undefined): string[]
function hasDeclaredRequirement(requirement: ScopeRequirement): boolean
```

Behavior:
- `allOf` means every listed scope must exist.
- `anyOf` means at least one listed scope must exist.
- If both are present, both clauses must pass.
- Empty/missing `anyOf` and `allOf` denies.
- Duplicate scope strings are de-duped before evaluation.

Error/edge cases:
- Empty requirement object: deny with reason `scope_requirement_empty`.
- Empty `scopes`: deny unless the requirement is invalid, then still deny.
- Empty arrays: treat as no declared requirement, not as public access.

Test file and assertions: `test/core/authorization.test.ts`
- denies `{}` and `{ anyOf: [] }`.
- passes `allOf` only when all scopes exist.
- passes `anyOf` when one scope exists.
- requires both clauses when both `allOf` and `anyOf` are present.
- `explainDenial()` includes missing scope names and never includes token text.

Realistic LOC: 65-80.

### `src/core/capabilityRegistry.ts`

Purpose: Validate adapter declarations once and expose indexed/visible capability sets per principal.

Imports:

```ts
import { UriTemplate } from '@modelcontextprotocol/sdk/shared/uriTemplate.js'
import type {
  CapabilityKind,
  GovernedAdapter,
  GovernedCapability,
  GovernedPrincipal,
  AnyPromptCapability,
  AnyToolCapability,
  ResourceCapability,
  ResourceTemplateCapability,
  ScopeRequirement,
} from './types.js'
import { satisfiesScopes } from './authorization.js'
```

Exact exported API:

```ts
export interface CapabilityRegistry {
  adapter: GovernedAdapter
  tools: ReadonlyMap<string, AnyToolCapability>
  resourcesByUri: ReadonlyMap<string, ResourceCapability>
  resourceTemplates: readonly RegisteredResourceTemplateCapability[]
  prompts: ReadonlyMap<string, AnyPromptCapability>
  scopes: readonly string[]
}

export interface RegisteredResourceTemplateCapability {
  capability: ResourceTemplateCapability
  template: UriTemplate
}

export interface VisibleCapabilities {
  tools: AnyToolCapability[]
  resources: ResourceCapability[]
  resourceTemplates: ResourceTemplateCapability[]
  prompts: AnyPromptCapability[]
}

export function validateAdapter(adapter: GovernedAdapter): void
export function createCapabilityRegistry(adapter: GovernedAdapter): CapabilityRegistry
export function visibleCapabilities(registry: CapabilityRegistry, principal: GovernedPrincipal | null): VisibleCapabilities
export function capabilityScopes(capability: GovernedCapability): readonly string[]
export function requirementScopes(requirement: ScopeRequirement): string[]
```

Key internal functions:

```ts
function assertUnique(names: readonly string[], label: string): void
function assertValidName(name: string, label: string): void
function assertRequirement(requirement: ScopeRequirement, label: string): void
function collectScopes(adapter: GovernedAdapter): string[]
function visible<T extends GovernedCapability>(items: Iterable<T>, principal: GovernedPrincipal | null): T[]
```

Error/edge cases:
- Duplicate tool names: throw `invalid_adapter:duplicate_tool:<name>`.
- Duplicate prompt names: throw `invalid_adapter:duplicate_prompt:<name>`.
- Duplicate fixed resource URIs: throw `invalid_adapter:duplicate_resource_uri:<uri>`.
- Invalid resource template syntax: `new UriTemplate()` throws; wrap as `invalid_adapter:resource_template:<name>`.
- Missing/empty scope requirement: throw `invalid_adapter:empty_scope_requirement:<kind>:<name>`.
- Missing handler/read/get function: throw `invalid_adapter:missing_handler:<kind>:<name>`.
- Null principal always sees no scoped capabilities because `satisfiesScopes(new Set(), req)` denies by default.

Test file and assertions: `test/core/capabilityRegistry.test.ts`
- valid example adapter builds maps and sorted unique scope list.
- duplicate names/URIs throw deterministic errors.
- empty scope requirements throw.
- `visibleCapabilities()` hides capabilities from null/under-scoped principals and returns all allowed ones for a scoped principal.

Realistic LOC: 120-145.

### `src/core/audit.ts`

Purpose: Emit structured stdout audit records for allow/deny/error decisions without leaking secrets.

Imports:

```ts
import type { CapabilityKind, GovernedPrincipal, ScopeRequirement } from './types.js'
```

Exact exported API:

```ts
export type AuditDecision = 'allow' | 'deny' | 'error'

export interface AuditEventInput {
  kind: CapabilityKind
  capability: string
  principal: GovernedPrincipal | null
  requiredScopes: ScopeRequirement
  decision: AuditDecision
  requestId: string
  latencyMs: number
  args?: unknown
  error?: unknown
}

export interface AuditRecord {
  event: 'mcp_capability_access'
  timestamp: string
  kind: CapabilityKind
  capability: string
  subject: string | null
  clientId?: string
  requiredScopes: string[]
  decision: AuditDecision
  requestId: string
  latencyMs: number
  args?: unknown
  error?: string
}

export function auditEvent(input: AuditEventInput): void
export function auditRecord(input: AuditEventInput, now?: Date): AuditRecord
export function redactValue(value: unknown): unknown
```

Key internal functions:

```ts
function errorMessage(error: unknown): string | undefined
function sortedRequirementScopes(requirement: ScopeRequirement): string[]
function isSensitiveKey(key: string): boolean
```

Error/edge cases:
- `auditEvent()` must never throw; catch JSON/stringify/stdout errors and write a minimal fallback to `console.error`.
- Redact object keys containing `authorization`, `cookie`, `token`, `secret`, `password`, `api_key`, or `apikey`.
- Cap nested redaction depth, e.g. 6 levels, to avoid recursive/cyclic structures.

Test file and assertions: `test/core/audit.test.ts`
- `auditRecord()` maps subject/clientId from principal.
- redacts sensitive nested keys and arrays.
- stringifies unknown errors to a bounded message.
- `auditEvent()` writes one JSON line to a stubbed `process.stdout.write`.

Realistic LOC: 90-110.

### `src/core/requestId.ts`

Purpose: Generate fallback request/audit IDs when no inbound or JSON-RPC request ID is available.

Imports:

```ts
import { randomUUID } from 'node:crypto'
```

Exact exported API:

```ts
export function newRequestId(): string
```

Key internal functions: none.

Error/edge cases: none beyond `randomUUID()` exceptions, which should not be caught.

Test file and assertions: `test/core/requestId.test.ts`
- returns a non-empty string matching UUID v4 shape.
- successive calls differ.

Realistic LOC: 5-12.

### `src/core/toolResult.ts`

Purpose: Normalize adapter return values into MCP `CallToolResult` and construct safe tool errors.

Current diff: replaces the finance-specific name and keeps the existing JSON text result behavior (`finance-mcp-v3/src/mcp/toolResult.ts:1-11`).

Imports:

```ts
import type { CallToolResult, TextContent } from '@modelcontextprotocol/sdk/types.js'
```

Exact exported API:

```ts
export interface ShellToolResult extends CallToolResult {
  content: TextContent[]
}

export function toToolResult(value: unknown): CallToolResult
export function errorResult(code: string, message: string): CallToolResult
export function isCallToolResult(value: unknown): value is CallToolResult
```

Key internal functions:

```ts
function safeJson(value: unknown): string
```

Error/edge cases:
- If `value` already has a `content` array, return it as `CallToolResult`.
- If `JSON.stringify()` fails, return `String(value)`.
- `errorResult()` returns `{ isError: true, content: [{ type: 'text', text: `${code}: ${message}` }] }`; never include raw token/authorization values.

Test file and assertions: `test/core/toolResult.test.ts`
- wraps plain objects as one JSON text content block.
- passes through an existing `CallToolResult`.
- returns `isError: true` for `errorResult()`.
- handles circular input without throwing.

Realistic LOC: 30-40.

### `src/core/manifest.ts`

Purpose: Derive advertised OAuth scopes from adapter capability declarations.

Verdict: do not delete `manifest.ts`; delete the old file-backed `config/toolsManifest.ts` and `config/tools_manifest.json` after discovery is switched. The wrapper still needs a small pure module so discovery can advertise the adapter's scope union without importing adapter files into core auth.

Why: current `toolsManifest.ts` reads a filesystem JSON at module load (`finance-mcp-v3/src/config/toolsManifest.ts:1-20`). That is not a reusable shell seam. However, removing the manifest module entirely would force `auth/discovery.ts` to know adapter internals.

Imports:

```ts
import type { GovernedAdapter, ScopeRequirement } from './types.js'
```

Exact exported API:

```ts
export function launchedScopes(adapter: GovernedAdapter): string[]
export function scopesFromRequirement(requirement: ScopeRequirement): string[]
```

Code:

```ts
import type { GovernedAdapter, ScopeRequirement } from './types.js'

export function launchedScopes(adapter: GovernedAdapter): string[] {
  return [
    ...new Set([
      ...adapter.tools.flatMap((capability) => scopesFromRequirement(capability.requiredScopes)),
      ...adapter.resources.flatMap((capability) => scopesFromRequirement(capability.requiredScopes)),
      ...(adapter.resourceTemplates ?? []).flatMap((capability) =>
        scopesFromRequirement(capability.requiredScopes),
      ),
      ...adapter.prompts.flatMap((capability) => scopesFromRequirement(capability.requiredScopes)),
    ]),
  ].sort()
}

export function scopesFromRequirement(requirement: ScopeRequirement): string[] {
  return [...new Set([...(requirement.anyOf ?? []), ...(requirement.allOf ?? [])])].sort()
}
```

Key internal functions: none beyond exported `scopesFromRequirement()`.

Error/edge cases:
- Does not validate empty requirements; `capabilityRegistry.validateAdapter()` owns that.
- Produces stable sorted unique scopes.

Test file and assertions: `test/core/manifest.test.ts`
- returns unique sorted scopes from tools/resources/templates/prompts.
- includes both `anyOf` and `allOf` scopes.
- returns `[]` for an adapter with no capabilities only if validation is not invoked.

Realistic LOC: 30-45.

RISK:
- If `auth/discovery.ts` must literally move as-is, adapter-derived scopes are impossible without a mutable global. The clean buildable route is a small `discovery.ts` diff: pass `scopesSupported` from `app.ts`.

### `src/core/runtime.ts`

Purpose: Build the MCP server/transport from a `GovernedAdapter`, install filtered list handlers, enforce scopes on invoke/read/get, and audit every guarded decision.

Current diff: replaces the inline `createFinanceMcpRuntime(settings)` that registers `finance_ping` directly (`finance-mcp-v3/src/mcp/runtime.ts:16-31`).

Imports:

```ts
import { StreamableHTTPTransport } from '@hono/mcp'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import {
  CallToolRequestSchema,
  ErrorCode,
  GetPromptRequestSchema,
  ListPromptsRequestSchema,
  ListResourceTemplatesRequestSchema,
  ListResourcesRequestSchema,
  ListToolsRequestSchema,
  McpError,
  ReadResourceRequestSchema,
  type CallToolResult,
  type GetPromptResult,
  type ListPromptsResult,
  type ListResourceTemplatesResult,
  type ListResourcesResult,
  type ListToolsResult,
  type ReadResourceResult,
} from '@modelcontextprotocol/sdk/types.js'
import type { RequestHandlerExtra } from '@modelcontextprotocol/sdk/shared/protocol.js'
import { UriTemplate } from '@modelcontextprotocol/sdk/shared/uriTemplate.js'
import { getParseErrorMessage, normalizeObjectSchema, safeParseAsync } from '@modelcontextprotocol/sdk/server/zod-compat.js'
import { toJsonSchemaCompat } from '@modelcontextprotocol/sdk/server/zod-json-schema-compat.js'
import type { Settings } from './config/settings.js'
import { principalFromAuthInfo } from './auth/principal.js'
import { auditEvent } from './audit.js'
import { evaluateScopes, type AuthorizationDecision } from './authorization.js'
import { createCapabilityRegistry, visibleCapabilities, type CapabilityRegistry } from './capabilityRegistry.js'
import { newRequestId } from './requestId.js'
import { errorResult, toToolResult } from './toolResult.js'
import type { AnyPromptCapability, AnyToolCapability, GovernedAdapter, GovernedAdapterContext, GovernedCapability, ResourceCapability, ResourceTemplateCapability } from './types.js'
```

Exact exported API:

```ts
export interface GovernedMcpRuntime {
  mcp: McpServer
  transport: StreamableHTTPTransport
  registry: CapabilityRegistry
}

export function createGovernedMcpRuntime(adapter: GovernedAdapter, settings: Settings): GovernedMcpRuntime
```

Key internal functions:

```ts
function installToolHandlers(mcp: McpServer, registry: CapabilityRegistry): void
function installResourceHandlers(mcp: McpServer, registry: CapabilityRegistry): void
function installPromptHandlers(mcp: McpServer, registry: CapabilityRegistry): void
function contextFromExtra(extra: RequestHandlerExtra<any, any>): GovernedAdapterContext
function requestIdFromExtra(extra: RequestHandlerExtra<any, any>): string
function headerValue(extra: RequestHandlerExtra<any, any>, name: string): string | undefined
function authorize(ctx: GovernedAdapterContext, capability: GovernedCapability): AuthorizationDecision
function toToolDefinition(capability: AnyToolCapability): ListToolsResult['tools'][number]
function toResourceDefinition(capability: ResourceCapability): ListResourcesResult['resources'][number]
function toResourceTemplateDefinition(capability: ResourceTemplateCapability): ListResourceTemplatesResult['resourceTemplates'][number]
function toPromptDefinition(capability: AnyPromptCapability): ListPromptsResult['prompts'][number]
async function parseToolArgs(capability: AnyToolCapability, rawArgs: unknown): Promise<unknown>
async function parsePromptArgs(capability: AnyPromptCapability, rawArgs: unknown): Promise<unknown>
async function runToolWithAudit(capability: AnyToolCapability, rawArgs: unknown, extra: RequestHandlerExtra<any, any>): Promise<CallToolResult>
async function readResourceWithAudit(capability: ResourceCapability, uri: URL, extra: RequestHandlerExtra<any, any>): Promise<ReadResourceResult>
async function readTemplateWithAudit(capability: ResourceTemplateCapability, uri: URL, variables: Record<string, string | string[]>, extra: RequestHandlerExtra<any, any>): Promise<ReadResourceResult>
async function getPromptWithAudit(capability: AnyPromptCapability, rawArgs: unknown, extra: RequestHandlerExtra<any, any>): Promise<GetPromptResult>
```

Context construction:
- `authInfo`: from `extra.authInfo`, which `@hono/mcp` sets from `ctx.get("auth")` (`/private/tmp/mcp-shell-sdk-inspect/hono-mcp/dist/index.js:219-220`, `/private/tmp/mcp-shell-sdk-inspect/hono-mcp/dist/index.js:278-280`).
- `principal`: `principalFromAuthInfo(extra.authInfo ?? null)`. Current v3 already maps `AuthInfo.scopes` into a Set (`finance-mcp-v3/src/auth/principal.ts:9-23`).
- `signal`: from `extra.signal`, documented on `RequestHandlerExtra` (`/private/tmp/mcp-shell-sdk-inspect/sdk/dist/esm/shared/protocol.d.ts:173-181`).
- `requestId`: prefer `x-request-id` from `extra.requestInfo.headers`, then `String(extra.requestId)`, then `newRequestId()`. SDK `RequestInfo.headers` is a string/string-array map (`/private/tmp/mcp-shell-sdk-inspect/sdk/dist/esm/types.d.ts:7948-7957`).

Registration approach:
- Use `new McpServer({ name: settings.serviceName, version: settings.version }, { instructions: adapter.instructions })`.
- Do not call `mcp.registerTool/registerResource/registerPrompt` for governed capabilities.
- Call `mcp.server.registerCapabilities({ tools: { listChanged: true }, resources: { listChanged: true }, prompts: { listChanged: true } })`, then install low-level handlers through `mcp.server.setRequestHandler()`. `Server.registerCapabilities()` and `setRequestHandler()` are public (`/private/tmp/mcp-shell-sdk-inspect/sdk/dist/esm/server/index.d.ts:103-111`).

Tool wrapper pseudocode:

```ts
mcp.server.setRequestHandler(CallToolRequestSchema, async (request, extra) => {
  const capability = registry.tools.get(request.params.name)
  if (!capability) {
    throw new McpError(ErrorCode.InvalidParams, `Tool ${request.params.name} not found`)
  }

  const ctx = contextFromExtra(extra)
  const started = Date.now()
  const decision = evaluateScopes(ctx.principal?.scopes ?? new Set(), capability.requiredScopes)

  if (!decision.allowed) {
    auditEvent({
      kind: 'tool',
      capability: capability.name,
      principal: ctx.principal,
      requiredScopes: capability.requiredScopes,
      decision: 'deny',
      requestId: ctx.requestId,
      latencyMs: Date.now() - started,
      args: request.params.arguments,
      error: decision.reason,
    })
    return errorResult('forbidden', 'Forbidden')
  }

  try {
    const args = await parseToolArgs(capability, request.params.arguments)
    const value = await capability.handler(args as never, ctx)
    auditEvent({ kind: 'tool', capability: capability.name, principal: ctx.principal, requiredScopes: capability.requiredScopes, decision: 'allow', requestId: ctx.requestId, latencyMs: Date.now() - started })
    return toToolResult(value)
  } catch (error) {
    auditEvent({ kind: 'tool', capability: capability.name, principal: ctx.principal, requiredScopes: capability.requiredScopes, decision: 'error', requestId: ctx.requestId, latencyMs: Date.now() - started, args: request.params.arguments, error })
    return errorResult('tool_error', error instanceof Error ? error.message : String(error))
  }
})
```

List handlers:
- `tools/list`: return only `visibleCapabilities(registry, ctx.principal).tools`.
- `resources/list`: return only visible fixed resources plus visible template list results. If a visible template `list()` throws, fail the list request with `McpError(ErrorCode.InternalError, ...)`.
- `resources/templates/list`: return visible templates only.
- `prompts/list`: return visible prompts only.

Read/get handlers:
- Unknown fixed URI/template/name: throw `McpError(ErrorCode.InvalidParams, "... not found")`.
- Under-scoped resource or prompt: audit `deny` and throw the same not-found style error to avoid making hidden list entries discoverable.
- Under-scoped tool: return `errorResult('forbidden', 'Forbidden')` because `tools/call` has a normal error result envelope; this mirrors SDK high-level behavior where tool handler errors are returned as `isError` (`/private/tmp/mcp-shell-sdk-inspect/sdk/dist/esm/server/mcp.js:135-161`).

Schema conversion and validation:
- For tool `inputSchema/outputSchema`, use SDK exported helpers `normalizeObjectSchema()`, `safeParseAsync()`, and `toJsonSchemaCompat()` (`/private/tmp/mcp-shell-sdk-inspect/sdk/dist/esm/server/zod-compat.d.ts:46-64`, `/private/tmp/mcp-shell-sdk-inspect/sdk/dist/esm/server/zod-json-schema-compat.d.ts:1-8`).
- For prompt args, validate `argsSchema` with `safeParseAsync()` if present, but list metadata comes from adapter-provided `arguments` because SDK prompt argument derivation is internal to `mcp.js`.

Error/edge cases:
- Invalid adapter: `createCapabilityRegistry()` throws before server construction finishes.
- `requireAuth=false` plus no token: principal is null; all scoped capabilities remain hidden/denied.
- Batched JSON-RPC requests: each callback receives its own SDK `extra.requestId`; audit per callback.
- Client-supplied JSON-RPC id is not trusted as trace id if `x-request-id` is present.
- A resource template with no `list()` is visible in `resources/templates/list`, but contributes nothing to `resources/list`.

Test file and assertions: `test/core/runtime.test.ts`
- With no auth info, `tools/list`, `resources/list`, and `prompts/list` hide all scoped example capabilities.
- With fake transport injecting `AuthInfo.scopes = ['example:tool:read']`, `tools/list` includes only `example_ping`; calling it succeeds and audit logs allow.
- Direct call to `example_ping` without scope returns `isError: true` and logs deny.
- Authorized resource read returns `contents[0].uri === 'example://status'`; unauthorized read throws/not-found and logs deny.
- Authorized prompt get returns one user text message; unauthorized get throws/not-found and logs deny.
- Invalid tool args return `isError: true` and do not invoke the handler.

Realistic LOC: 210-260.

RISK:
- A plain `InMemoryTransport` client test does not exercise auth because it does not populate `extra.authInfo`. Add a tiny test transport helper that forwards messages with `MessageExtraInfo.authInfo`, or test through Hono `app.request()` with mocked bearer middleware.

## Core Auth/Config/Health Moves

### `src/core/auth/principal.ts` (diff only)

Purpose: Convert SDK `AuthInfo` to shell principal used by scope gates.

Current diff: rename `Principal` to `GovernedPrincipal`, rename `permissions` to `scopes`, keep subject/clientId derivation logic (`finance-mcp-v3/src/auth/principal.ts:1-28`).

Imports:

```ts
import type { AuthInfo } from '@modelcontextprotocol/sdk/server/auth/types.js'
import type { GovernedPrincipal } from '../types.js'
```

Exact exported API:

```ts
export function principalFromAuthInfo(authInfo: AuthInfo | null | undefined): GovernedPrincipal | null
```

Key internal functions:

```ts
function isClaimsRecord(value: unknown): value is Record<string, unknown>
```

Error/edge cases:
- Null/undefined auth info returns null.
- Prefer `claims.sub` when present; otherwise use `authInfo.clientId`.
- `clientId` remains optional if empty.
- `scopes` is a Set from `authInfo.scopes`; no mutation by callers.

Test file and assertions: `test/core/auth/principal.test.ts`
- maps `extra.claims.sub` to subject.
- falls back to `clientId`.
- maps scopes into a Set.
- null input returns null.

Realistic LOC: 30-40.

### `src/core/auth/jwt.ts` (move mostly as-is)

Purpose: Auth0 RS256 JWT verifier plus Hono bearer middleware that stores SDK `AuthInfo` for `@hono/mcp`.

Current diff: move from `src/auth/jwt.ts`; update imports to `../config/settings.js`, `./discovery.js`, and `./principal.js`. Keep verifier behavior and challenge modes (`finance-mcp-v3/src/auth/jwt.ts:27-72`).

Exports unchanged except principal type:

```ts
export type JwtVerifier = JWTVerifyGetKey
export interface AuthVariables {
  auth: AuthInfo
  principal: GovernedPrincipal | null
}
export type AuthEnv = { Variables: AuthVariables }
export function verifyAuth0AccessToken(token: string, settings: Settings, verifier?: JwtVerifier): Promise<AuthInfo>
export function authMiddleware(settings: Settings, verifier?: JwtVerifier): MiddlewareHandler<AuthEnv>
```

Key internal functions: `jwks()`, `scopesFromClaims()`, `clientIdFromClaims()`; same behavior as current (`finance-mcp-v3/src/auth/jwt.ts:74-110`).

Error/edge cases:
- Invalid/missing tokens return 401 with the MCP bearer challenge and do not echo token text; current tests already prove this (`finance-mcp-v3/test/auth/jwt.test.ts:79-101`).
- Scope claim and Auth0 permissions claim are merged/deduped/sorted (`finance-mcp-v3/src/auth/jwt.ts:91-100`).

Test file and assertions: move current `test/auth/jwt.test.ts` to `test/core/auth/jwt.test.ts`, update imports, and change `principal.permissions` assertions to `principal.scopes`.

Realistic LOC: 110-115.

### `src/core/auth/discovery.ts` (move plus minimal diff)

Purpose: OAuth authorization-server metadata and MCP protected-resource metadata routes.

Current diff: current `discoveryRoutes()` imports file-backed `launchedScopes()` and hardcodes resource name (`finance-mcp-v3/src/auth/discovery.ts:1-5`, `finance-mcp-v3/src/auth/discovery.ts:37-44`, `finance-mcp-v3/src/auth/discovery.ts:61-77`). To derive scopes from adapter cleanly, pass scopes into discovery.

Imports:

```ts
import { simpleMcpAuthRouter } from '@hono/mcp'
import type { OAuthMetadata } from '@modelcontextprotocol/sdk/shared/auth.js'
import { Hono } from 'hono'
import type { Settings } from '../config/settings.js'
```

Exact exported API:

```ts
export type OidcMetadata = Record<string, unknown>

export interface DiscoveryDeps {
  fetchOidc?: (url: string) => Promise<OidcMetadata>
}

export interface DiscoveryOptions extends DiscoveryDeps {
  scopesSupported: readonly string[]
}

export function protectedResourceMetadataUrl(settings: Settings): string
export function mcpResourceUrl(settings: Settings): URL
export function mcpBearerChallenge(settings: Settings): string
export function discoveryRoutes(settings: Settings, options: DiscoveryOptions): Hono
```

Key internal functions:

```ts
async function auth0AuthorizationServerMetadata(settings: Settings, options: DiscoveryOptions): Promise<Auth0AuthorizationServerMetadata>
async function fetchOidcMetadata(url: string): Promise<OidcMetadata>
function stringField(source: OidcMetadata, key: string): string
function optionalStringField(source: OidcMetadata, key: string): string | undefined
function stringArrayField(source: OidcMetadata, key: string): string[] | undefined
```

Error/edge cases:
- Auth0 metadata fetch non-2xx still throws `auth0_metadata_fetch_failed:<status>` (`finance-mcp-v3/src/auth/discovery.ts:80-86`).
- Missing required OIDC string fields still throw `auth0_metadata_missing:<key>` (`finance-mcp-v3/src/auth/discovery.ts:88-94`).
- `scopesSupported` should be `launchedScopes(adapter)` from `app.ts`.

Test file and assertions: move/update `test/auth/discovery.test.ts` to `test/core/auth/discovery.test.ts`.
- Assert protected resource metadata uses path-specific URL as current tests do (`finance-mcp-v3/test/auth/discovery.test.ts:29-52`).
- Assert `scopes_supported` equals injected adapter scopes, not old `tools_manifest.json`.
- Assert Auth0 metadata uses injected OIDC fetch and same endpoint fields as current tests (`finance-mcp-v3/test/auth/discovery.test.ts:54-89`).

Realistic LOC: 105-115.

RISK:
- This is not a literal move-as-is. It is the minimal correction required by the adapter-derived manifest verdict.

### `src/core/config/env.ts` (move as-is)

Purpose: Small env parsing helpers for required strings, optional strings, booleans, and ints.

Current diff: none except path. Current behavior is already generic (`finance-mcp-v3/src/config/env.ts:1-41`).

Exact exported API:

```ts
export type EnvSource = Record<string, string | undefined>
export function requiredString(env: EnvSource, name: string): string
export function optionalString(env: EnvSource, name: string, defaultValue?: string): string | undefined
export function bool(env: EnvSource, name: string, defaultValue: boolean): boolean
export function int(env: EnvSource, name: string, defaultValue: number): number
```

Key internal functions: none.

Error/edge cases:
- Missing required env throws `missing_required_env:<name>`.
- Blank strings use default.
- Invalid ints throw `invalid_int_env:<name>`.

Test file and assertions: `test/core/config/env.test.ts`
- blank optional string returns default.
- bool accepts `1,true,yes,on`.
- invalid int throws.

Realistic LOC: 41.

### `src/core/config/settings.ts` (diff only)

Purpose: Load shell settings with generic env names and backwards-compatible finance fallbacks during extraction.

Current diff: genericize env prefixes and add `resourceName`; keep URL/path normalization and port precedence behavior from current file (`finance-mcp-v3/src/config/settings.ts:7-20`, `finance-mcp-v3/src/config/settings.ts:22-55`, `finance-mcp-v3/src/config/settings.ts:57-69`).

Imports:

```ts
import { bool, int, optionalString, type EnvSource } from './env.js'
```

Exact exported API:

```ts
export interface Settings {
  serviceName: string
  resourceName: string
  environment: string
  version: string
  publicBaseUrl: string
  mcpPath: string
  authIssuer: string
  authAudience: string
  jwksUrl: string
  auth0OpenidConfigurationUrl: string
  requireAuth: boolean
  bindHost: string
  port: number
}

export function loadSettings(env: EnvSource): Settings
```

Key internal functions:

```ts
function firstString(env: EnvSource, names: readonly string[], defaultValue: string): string
function firstOptionalString(env: EnvSource, names: readonly string[]): string | undefined
function normalizeBaseUrl(value: string): string
function normalizeIssuer(value: string): string
function normalizePath(value: string): string
```

Env contract:
- Prefer `MCP_SHELL_SERVICE_NAME`, fallback `FINANCE_SERVICE_NAME`, default `mcp-shell`.
- Prefer `MCP_SHELL_RESOURCE_NAME`, fallback `FINANCE_RESOURCE_NAME`, default `SprintRay MCP Shell`.
- Prefer `MCP_SHELL_ENVIRONMENT`, fallback `FINANCE_ENVIRONMENT`, `ENVIRONMENT`, `ENV`, default `dev`.
- Prefer `MCP_SHELL_VERSION`, fallback `FINANCE_VERSION`, `npm_package_version`, default `0.1.0`.
- Prefer `MCP_SHELL_PUBLIC_BASE_URL`, fallback `FINANCE_PUBLIC_BASE_URL`, default current dev URL.
- Prefer `MCP_SHELL_MCP_PATH`, fallback `FINANCE_MCP_PATH`, default `/mcp`.
- Prefer `MCP_SHELL_AUTH_ISSUER`, fallback `FINANCE_AUTH_ISSUER`, default current dev issuer.
- Prefer `MCP_SHELL_AUTH_AUDIENCE`, fallback `FINANCE_AUTH_AUDIENCE`, default `https://mcp-shell.local`.
- Prefer `MCP_SHELL_JWKS_URL`, fallback `FINANCE_JWKS_URL`, default `${authIssuer}.well-known/jwks.json`.
- Prefer `MCP_SHELL_AUTH0_OPENID_CONFIGURATION_URL`, fallback `FINANCE_AUTH0_OPENID_CONFIGURATION_URL`, default `${authIssuer}.well-known/openid-configuration`.
- Prefer `MCP_SHELL_REQUIRE_AUTH`, fallback `FINANCE_MCP_REQUIRE_AUTH`, default `true`.
- Prefer `MCP_SHELL_BIND_HOST`, fallback `FINANCE_BIND_HOST`, `HOST`, default `0.0.0.0`.
- Prefer `MCP_SHELL_PORT`, fallback `FINANCE_PORT`, `PORT`, default `8000`.

Error/edge cases:
- Normalize issuer to trailing slash.
- Normalize base URL without trailing slash.
- Normalize path to leading slash and no trailing slash except `/`.
- Generic env wins over finance fallback.

Test file and assertions: `test/core/config/settings.test.ts`
- generic env wins over finance env.
- finance env still works during migration.
- path/issuer/base URL normalization matches current behavior.
- port precedence works for generic, finance, then `PORT`.

Realistic LOC: 85-105.

### `src/core/health.ts`

Purpose: Health and readiness route factory; `/ready` delegates to optional adapter readiness.

Current diff: current `/health` and `/ready` are dependency-free and read process env directly (`finance-mcp-v3/src/health.ts:3-31`). New version takes settings and adapter.

Imports:

```ts
import { Hono } from 'hono'
import type { Settings } from './config/settings.js'
import type { GovernedAdapter } from './types.js'
```

Exact exported API:

```ts
export interface HealthInfo {
  service: string
  version: string
  environment: string
  status: 'ok'
}

export interface ReadyInfo extends HealthInfo {
  ready: boolean
  reason?: string
}

export function healthInfo(settings: Pick<Settings, 'serviceName' | 'version' | 'environment'>): HealthInfo
export function uptimeSeconds(now?: number): number
export async function readinessInfo(settings: Settings, adapter: GovernedAdapter): Promise<ReadyInfo>
export function healthRoutes(settings: Settings, adapter: GovernedAdapter): Hono
```

Key internal functions:

```ts
function readyReason(error: unknown): string
```

Error/edge cases:
- `/health` never calls adapter readiness and returns 200.
- `/ready` returns 200 when `adapter.ready` is missing or resolves.
- `/ready` returns 503 with `{ ready: false, reason }` when `adapter.ready()` throws/rejects.
- Do not expose stack traces in `reason`; use bounded error message.

Test file and assertions: `test/core/health.test.ts`
- `healthInfo(settings)` reports settings values.
- `/health` returns 200 without invoking `ready`.
- `/ready` returns 200 when ready resolves.
- `/ready` returns 503 when ready rejects.

Realistic LOC: 45-60.

## Boot Files

### `src/app.ts` (diff)

Purpose: Compose one concrete adapter with core routes and runtime without booting a listener.

Current diff: keep side-effect-free factory shape and optional verifier dependency (`finance-mcp-v3/src/app.ts:8-31`); add adapter injection and adapter-derived scopes.

Imports:

```ts
import { Hono } from 'hono'
import { exampleAdapter } from './adapters/example/index.js'
import { discoveryRoutes } from './core/auth/discovery.js'
import { authMiddleware, type AuthEnv, type JwtVerifier } from './core/auth/jwt.js'
import { loadSettings, type Settings } from './core/config/settings.js'
import { launchedScopes } from './core/manifest.js'
import { createGovernedMcpRuntime } from './core/runtime.js'
import { healthRoutes } from './core/health.js'
import type { GovernedAdapter } from './core/types.js'
```

Exact exported API:

```ts
export interface AppDeps {
  verifier?: JwtVerifier
  adapter?: GovernedAdapter
  fetchOidc?: (url: string) => Promise<Record<string, unknown>>
}

export function createApp(settings?: Settings, deps?: AppDeps): Hono<AuthEnv>
```

Key internal functions:

```ts
function defaultSettings(): Settings
```

Behavior:
- `const resolvedSettings = settings ?? loadSettings(process.env)`.
- `const adapter = deps.adapter ?? exampleAdapter`.
- Build `runtime` once per app factory call.
- Route `/health` and `/ready` with `healthRoutes(resolvedSettings, adapter)`.
- Route discovery with `discoveryRoutes(resolvedSettings, { fetchOidc: deps.fetchOidc, scopesSupported: launchedScopes(adapter) })`.
- Mount `authMiddleware()` only when `settings.requireAuth` is true, same as current behavior (`finance-mcp-v3/src/app.ts:22-24`).
- In the MCP route, connect once if `!runtime.mcp.isConnected()` and delegate to `runtime.transport.handleRequest(c)`, same as current behavior (`finance-mcp-v3/src/app.ts:25-30`).

Error/edge cases:
- Invalid adapter fails at app creation, not first request.
- Runtime connection failure propagates as request failure.
- No concrete adapter imports from `core/*`; only `app.ts` names `adapters/example`.

Test file and assertions: `test/app.test.ts`
- injecting a fixture adapter changes discovery scopes.
- `/mcp` is protected when `requireAuth=true`.
- `/health` remains public when auth is required.
- runtime connects once across multiple MCP requests.

Realistic LOC: 45-60.

### `src/server.ts`

Purpose: Process entrypoint; load settings, create app, start Hono node server, log start event.

Current diff: import paths only; current behavior is already correct (`finance-mcp-v3/src/server.ts:1-13`).

Imports:

```ts
import { serve } from '@hono/node-server'
import { createApp } from './app.js'
import { loadSettings } from './core/config/settings.js'
```

Exact exported API: none.

Key internal functions: none.

Error/edge cases:
- No catch block; startup errors should crash the process.
- Log must not include secrets.

Test file and assertions: no direct unit test. Covered by `npm run build` and app tests. Optional `test/server-import.test.ts` should not import `server.ts` because it starts a listener.

Realistic LOC: 13-16.

## Example Adapter

### `src/adapters/example/index.ts`

Purpose: Concrete acceptance fixture proving one scope-gated tool, resource, and prompt through the shell seam.

Imports:

```ts
import { z } from 'zod'
import type { GovernedAdapter } from '../../core/types.js'
```

Exact exported API:

```ts
export const exampleAdapter: GovernedAdapter
```

Actual adapter literal:

```ts
import { z } from 'zod'
import type { GovernedAdapter } from '../../core/types.js'

const pingInput = z.object({
  echo: z.string().optional(),
})

type PingInput = z.infer<typeof pingInput>

const promptArgs = {
  topic: z.string().optional(),
}

type ExamplePromptArgs = {
  topic?: string
}

export const exampleAdapter: GovernedAdapter = {
  id: 'example',
  name: 'mcp-shell-example',
  version: '0.1.0',
  instructions: 'Example governed adapter used to verify shell seams.',
  tools: [
    {
      name: 'example_ping',
      title: 'Example Ping',
      description: 'Scope-gated liveness tool for the shell seam.',
      requiredScopes: { allOf: ['example:tool:read'] },
      inputSchema: pingInput,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      handler: (args, ctx) => {
        const input = args as PingInput
        return {
          ok: true,
          echo: input.echo ?? 'pong',
          subject: ctx.principal?.subject ?? null,
          requestId: ctx.requestId,
        }
      },
    },
  ],
  resources: [
    {
      name: 'example_status',
      title: 'Example Status',
      uri: 'example://status',
      description: 'Scope-gated JSON status resource for the shell seam.',
      mimeType: 'application/json',
      requiredScopes: { allOf: ['example:resource:read'] },
      read: (uri, ctx) => ({
        contents: [
          {
            uri: uri.href,
            mimeType: 'application/json',
            text: JSON.stringify({
              ok: true,
              adapter: 'example',
              subject: ctx.principal?.subject ?? null,
              requestId: ctx.requestId,
            }),
          },
        ],
      }),
    },
  ],
  prompts: [
    {
      name: 'example_summary',
      title: 'Example Summary',
      description: 'Scope-gated prompt for the shell seam.',
      requiredScopes: { allOf: ['example:prompt:read'] },
      arguments: [
        {
          name: 'topic',
          description: 'Optional topic to summarize.',
          required: false,
        },
      ],
      argsSchema: promptArgs,
      get: (args, ctx) => {
        const input = args as ExamplePromptArgs
        return {
          description: 'Example governed prompt.',
          messages: [
            {
              role: 'user',
              content: {
                type: 'text',
                text: `Summarize ${input.topic ?? 'the mcp-shell example adapter'} for ${ctx.principal?.subject ?? 'the caller'}.`,
              },
            },
          ],
        }
      },
    },
  ],
}
```

Key internal functions: none; keep as a literal so it doubles as a seam fixture.

Error/edge cases:
- All three capabilities have non-empty `requiredScopes`.
- No `ready()` is needed; `/ready` treats missing ready as ready.
- The adapter should not import `core/runtime.ts` or any auth modules.

Test file and assertions: `test/adapters/example.test.ts`
- `validateAdapter(exampleAdapter)` does not throw.
- `launchedScopes(exampleAdapter)` equals `['example:prompt:read', 'example:resource:read', 'example:tool:read']`.
- Each capability has the expected required scope.

Realistic LOC: 65-85.

## Runtime Acceptance Tests

Recommended helper: `test/support/authTransport.ts`.

Purpose: Use SDK client tests while injecting `MessageExtraInfo.authInfo` into server transport messages, because plain `InMemoryTransport` does not carry AuthInfo.

Assertions:
- `listTools()` with `example:tool:read` sees `example_ping`; without it sees no tools.
- `callTool(example_ping)` with scope returns JSON text containing `ok: true`.
- `callTool(example_ping)` without scope returns `isError: true`.
- `listResources()` and `readResource()` enforce `example:resource:read`.
- `listPrompts()` and `getPrompt()` enforce `example:prompt:read`.
- Audit stdout contains one allow/deny record per guarded operation and redacts args.

## Migration Order

Goal: keep `npm test` green after each step where possible. Because local `node_modules` is absent, this is a build plan, not a test run.

1. Move `src/config/env.ts` to `src/core/config/env.ts`; leave `src/config/env.ts` as a re-export shim. Update no behavior. Tests still import old paths.
2. Move `src/config/settings.ts` to `src/core/config/settings.ts`; leave a re-export shim. Do not genericize env names yet. Tests stay green because behavior is identical.
3. Move `src/auth/principal.ts`, `src/auth/jwt.ts`, and `src/auth/discovery.ts` to `src/core/auth/*`; leave old re-export shims. Only import paths change. Current JWT/discovery tests should still pass.
4. Move `src/mcp/toolResult.ts`, `src/health.ts`, and `src/mcp/runtime.ts` under `src/core/*`; leave old re-export shims preserving `toFinanceToolResult` and `createFinanceMcpRuntime` aliases. Current runtime test should still pass because inline `finance_ping` remains.
5. Add net-new `types.ts`, `authorization.ts`, `capabilityRegistry.ts`, `audit.ts`, `requestId.ts`, and their tests. No production behavior changes.
6. Add `adapters/example/index.ts` and adapter validation/manifest tests. No existing route behavior changes.
7. Introduce `createGovernedMcpRuntime()` in `core/runtime.ts` next to the compatibility `createFinanceMcpRuntime()`. Test it with example adapter. Existing `createFinanceMcpRuntime()` still wraps the old inline behavior or a finance compatibility adapter exposing `finance_ping`.
8. Switch `app.ts` to `createGovernedMcpRuntime(deps.adapter ?? exampleAdapter, settings)`. This is a behavior change for default server capabilities unless the default adapter is a finance compatibility adapter. If the default is `exampleAdapter`, old `finance_ping` runtime test must be rewritten.
9. Switch discovery from file-backed `tools_manifest.json` to `launchedScopes(adapter)`. This is not no-behavior-change: current discovery advertises 11 configured tools/scopes (`finance-mcp-v3/config/tools_manifest.json:3-15`) while current runtime exposes only `finance_ping` (`finance-mcp-v3/src/mcp/runtime.ts:22-29`). Update discovery tests at this step.
10. Delete old shims, `src/config/toolsManifest.ts`, and `config/tools_manifest.json` only after all imports/tests use `core/manifest.ts`.

Verdict on "no behavior change":
- CONFIRMED possible for pure moves through step 7 using re-export shims and compatibility aliases.
- CONFIRMED not possible for adapter-derived discovery scopes without either retaining the old JSON manifest temporarily or accepting a discovery behavior change at step 9.

## Corrected File Table

| File | LOC | Kind | Status |
|---|---:|---|---|
| `src/core/types.ts` | 125 | net-new | CONFIRMED buildable with type-only SDK imports; plan's "no imports" should be relaxed |
| `src/core/authorization.ts` | 75 | net-new | CONFIRMED |
| `src/core/capabilityRegistry.ts` | 135 | net-new | CONFIRMED |
| `src/core/audit.ts` | 100 | net-new | CONFIRMED |
| `src/core/requestId.ts` | 8 | net-new | CONFIRMED |
| `src/core/runtime.ts` | 235 | diff/rewrite from `src/mcp/runtime.ts` | RISK if high-level `register*` is required; CONFIRMED buildable with low-level handlers |
| `src/core/toolResult.ts` | 35 | move+diff from `src/mcp/toolResult.ts` | CONFIRMED |
| `src/core/manifest.ts` | 38 | net-new replacing `src/config/toolsManifest.ts` | CONFIRMED; delete JSON only after discovery switch |
| `src/core/health.ts` | 55 | move+diff from `src/health.ts` | CONFIRMED |
| `src/core/config/settings.ts` | 95 | move+diff from `src/config/settings.ts` | CONFIRMED |
| `src/core/config/env.ts` | 41 | move as-is from `src/config/env.ts` | CONFIRMED |
| `src/core/auth/principal.ts` | 36 | move+diff from `src/auth/principal.ts` | CONFIRMED |
| `src/core/auth/jwt.ts` | 112 | move mostly as-is from `src/auth/jwt.ts` | CONFIRMED |
| `src/core/auth/discovery.ts` | 110 | move+minimal diff from `src/auth/discovery.ts` | RISK versus "move as-is"; required for adapter-derived scopes |
| `src/app.ts` | 55 | diff | CONFIRMED |
| `src/server.ts` | 14 | import-path diff | CONFIRMED |
| `src/adapters/example/index.ts` | 75 | net-new | CONFIRMED |
