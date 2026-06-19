# Lane D - SDK/protocol verification report

Scope: SDK/protocol reality only for `mcp-shell`.

Important source caveat: `/Users/josepaz/Desktop/AI/finance-mcp-v3/node_modules/` is absent. I verified the exact package versions pinned by `finance-mcp-v3/package-lock.json` by fetching/unpacking those tarballs into `/private/tmp/mcp-sdk-audit-unpacked/`. SDK citations below are written as node_modules-relative paths, and line numbers match the unpacked package files for the locked versions.

MCP spec cross-check used the official 2025-06-18 spec pages:

- `tools/list` and `tools/call`: https://modelcontextprotocol.io/specification/2025-06-18/server/tools
- `resources/list`, `resources/read`, `resources/templates/list`: https://modelcontextprotocol.io/specification/2025-06-18/server/resources
- `prompts/list`, `prompts/get`: https://modelcontextprotocol.io/specification/2025-06-18/server/prompts
- Streamable HTTP Accept requirements: https://modelcontextprotocol.io/specification/2025-06-18/basic/transports
- OAuth protected-resource requirements: https://modelcontextprotocol.io/specification/2025-06-18/basic/authorization

## 1. `McpServer.registerTool(...)` and call-time AuthInfo

Verdict: CONFIRMED.

Exact signature:

```ts
registerTool<
  OutputArgs extends ZodRawShapeCompat | AnySchema,
  InputArgs extends undefined | ZodRawShapeCompat | AnySchema = undefined
>(
  name: string,
  config: {
    title?: string
    description?: string
    inputSchema?: InputArgs
    outputSchema?: OutputArgs
    annotations?: ToolAnnotations
    _meta?: Record<string, unknown>
  },
  cb: ToolCallback<InputArgs>,
): RegisteredTool
```

Evidence:

- `@modelcontextprotocol/sdk/dist/esm/server/mcp.d.ts:150-157` declares the signature above.
- `ToolCallback` is backed by `BaseToolCallback`, whose shape is `(args, extra)` when an input schema is present, or `(extra)` when no input schema is present. See `@modelcontextprotocol/sdk/dist/esm/server/mcp.d.ts:250-261`.
- `RequestHandlerExtra` carries optional `authInfo`, plus `requestId` and `signal`. See `@modelcontextprotocol/sdk/dist/esm/shared/protocol.d.ts:173-181` and `:191-194`.
- `AuthInfo.scopes` is `string[]`. See `@modelcontextprotocol/sdk/dist/esm/server/auth/types.d.ts:4-16`.
- Runtime execution passes `extra` into the tool handler. See `@modelcontextprotocol/sdk/dist/esm/server/mcp.js:230-238`.

How a tool reads caller scopes at call time:

```ts
const scopes = new Set(extra.authInfo?.scopes ?? [])
```

For deny-by-default, missing `extra.authInfo` or missing scopes must be treated as denial.

Current v3 proof:

- `finance-mcp-v3/src/mcp/runtime.ts:22-29` already uses `mcp.registerTool('finance_ping', { description, inputSchema }, handler)`.
- The current handler ignores its formal `(args, extra)` parameters; that works in JS, but the wrapper should accept and use `extra`.

## 2. `registerResource` / `registerPrompt` signatures and resource templates

Verdict: CONFIRMED, with one important implementation detail.

Resource signatures:

```ts
registerResource(
  name: string,
  uriOrTemplate: string,
  config: ResourceMetadata,
  readCallback: ReadResourceCallback,
): RegisteredResource

registerResource(
  name: string,
  uriOrTemplate: ResourceTemplate,
  config: ResourceMetadata,
  readCallback: ReadResourceTemplateCallback,
): RegisteredResourceTemplate
```

Prompt signature:

```ts
registerPrompt<Args extends PromptArgsRawShape>(
  name: string,
  config: {
    title?: string
    description?: string
    argsSchema?: Args
  },
  cb: PromptCallback<Args>,
): RegisteredPrompt
```

Evidence:

- `registerResource` overloads are declared at `@modelcontextprotocol/sdk/dist/esm/server/mcp.d.ts:99-103`.
- `ResourceTemplate` must be instantiated with `new ResourceTemplate(uriTemplate, { list, complete? })`; the constructor and `listCallback` are declared at `@modelcontextprotocol/sdk/dist/esm/server/mcp.d.ts:222-245`.
- `registerPrompt` is declared at `@modelcontextprotocol/sdk/dist/esm/server/mcp.d.ts:181-185`.
- Prompt callbacks receive `extra` too. See `@modelcontextprotocol/sdk/dist/esm/server/mcp.d.ts:344`.

Template detail: the wrapper cannot pass a plain `{ uriTemplate }` object to `registerResource`. It must build an SDK `ResourceTemplate`.

Spec cross-check:

- Resource templates are exposed through `resources/templates/list`, not `resources/list`. The spec shows `resources/templates/list` for templates and `resources/list` for concrete resources.

## 3. Filtered list handlers for tools/resources/prompts

Verdict: PARTIAL, LOAD-BEARING.

The SDK gives a low-level override mechanism, but `McpServer` does not provide a first-class per-request visibility/filter callback.

Confirmed mechanisms:

- `McpServer.server` exposes the underlying low-level `Server`. See `@modelcontextprotocol/sdk/dist/esm/server/mcp.d.ts:14-18`.
- `Server.setRequestHandler(schema, handler)` exists and receives `(request, extra)`. See `@modelcontextprotocol/sdk/dist/esm/server/index.d.ts:109-111`.
- The lower-level `Protocol.setRequestHandler` explicitly says it replaces any previous request handler for the same method. See `@modelcontextprotocol/sdk/dist/esm/shared/protocol.d.ts:383-389`; implementation at `@modelcontextprotocol/sdk/dist/esm/shared/protocol.js:886-892`.
- High-level registered capabilities expose only a global `enabled: boolean`, not a per-request callback:
  - Tool: `@modelcontextprotocol/sdk/dist/esm/server/mcp.d.ts:266-289`
  - Resource: `@modelcontextprotocol/sdk/dist/esm/server/mcp.d.ts:303-319`
  - Resource template: `@modelcontextprotocol/sdk/dist/esm/server/mcp.d.ts:325-341`
  - Prompt: `@modelcontextprotocol/sdk/dist/esm/server/mcp.d.ts:345-361`

What high-level `McpServer` actually does:

- `tools/list` returns all globally enabled registered tools. It does not inspect `extra.authInfo`. See `@modelcontextprotocol/sdk/dist/esm/server/mcp.js:56-69`.
- `resources/list` returns globally enabled static resources, then calls template `listCallback(extra)` for dynamic concrete resources. See `@modelcontextprotocol/sdk/dist/esm/server/mcp.js:344-366`.
- `resources/templates/list` returns all registered templates and does not inspect `extra` or `enabled`. See `@modelcontextprotocol/sdk/dist/esm/server/mcp.js:368-374`.
- `prompts/list` returns all globally enabled registered prompts. It does not inspect `extra.authInfo`. See `@modelcontextprotocol/sdk/dist/esm/server/mcp.js:397-419`.
- `listChanged` is an advertised capability/notification, not a filtering mechanism. SDK capability schema includes it at `@modelcontextprotocol/sdk/dist/esm/types.d.ts:780-789`; the SDK sends list-changed methods via `McpServer.send*ListChanged()` at `@modelcontextprotocol/sdk/dist/esm/server/mcp.d.ts:200-210`.

Real wrapper requirement:

- Register wrapped tool/resource/prompt callbacks for call-time/read-time/get-time enforcement.
- Maintain the wrapper's own capability registry.
- After high-level registration installs default handlers, override low-level list handlers with:
  - `mcp.server.setRequestHandler(ListToolsRequestSchema, (request, extra) => filteredTools(extra))`
  - `mcp.server.setRequestHandler(ListResourcesRequestSchema, (request, extra) => filteredResources(extra))`
  - `mcp.server.setRequestHandler(ListResourceTemplatesRequestSchema, (request, extra) => filteredResourceTemplates(extra))`
  - `mcp.server.setRequestHandler(ListPromptsRequestSchema, (request, extra) => filteredPrompts(extra))`
- Do not implement per-request visibility by toggling `registered.enable()` / `disable()`: that is global mutable state and is unsafe under concurrent callers.

Spec cross-check:

- The spec defines `tools/list`, `resources/list`, `resources/templates/list`, and `prompts/list` as normal request/response methods. It does not define scopes or visibility callbacks. Filtering is an implementation responsibility.

## 4. Resource read enforcement

Verdict: CONFIRMED, with a template-read caveat.

Exact signatures:

```ts
type ReadResourceCallback =
  (uri: URL, extra: RequestHandlerExtra<ServerRequest, ServerNotification>) =>
    ReadResourceResult | Promise<ReadResourceResult>

type ReadResourceTemplateCallback =
  (uri: URL, variables: Variables, extra: RequestHandlerExtra<ServerRequest, ServerNotification>) =>
    ReadResourceResult | Promise<ReadResourceResult>
```

Evidence:

- Static read callback signature: `@modelcontextprotocol/sdk/dist/esm/server/mcp.d.ts:300-302`.
- Template read callback signature: `@modelcontextprotocol/sdk/dist/esm/server/mcp.d.ts:321-324`.
- High-level read handler calls `resource.readCallback(uri, extra)` for static resources. See `@modelcontextprotocol/sdk/dist/esm/server/mcp.js:376-385`.
- High-level read handler calls `template.readCallback(uri, variables, extra)` for matching templates. See `@modelcontextprotocol/sdk/dist/esm/server/mcp.js:386-390`.
- `RequestHandlerExtra.authInfo` and `AuthInfo.scopes` are available via the same evidence as section 1.

Where to gate:

- Gate in the wrapper's registered `readCallback` / `ReadResourceTemplateCallback` before calling the adapter handler.
- Treat `extra.authInfo?.scopes ?? []` as the caller's scopes.

Caveat:

- The high-level SDK checks `resource.enabled` for static resource reads, but it does not check `template.enabled` before template reads. Therefore template read enforcement must be inside the wrapper callback, not delegated to SDK enabled state.

## 5. `@hono/mcp` AuthInfo propagation from Hono context to handler `extra`

Verdict: CONFIRMED, provided the app sets `c.set('auth', authInfo)` before `transport.handleRequest(c)`.

Trace:

1. `finance-mcp-v3` mounts auth middleware before the MCP route when auth is required. See `finance-mcp-v3/src/app.ts:22-29`.
2. `finance-mcp-v3` verifies Auth0 JWTs and returns an SDK `AuthInfo` including `scopes`. See `finance-mcp-v3/src/auth/jwt.ts:27-45`.
3. The v3 middleware uses `@hono/mcp` `bearerAuth` and sets Hono variables `auth` and `principal`. See `finance-mcp-v3/src/auth/jwt.ts:48-59`.
4. Hono bearer auth calls `verifyToken(token, c)` with the Hono context. See `hono/dist/types/middleware/bearer-auth/index.d.ts:33-38` and runtime call at `hono/dist/middleware/bearer-auth/index.js:64-67`.
5. `@hono/mcp` `StreamableHTTPTransport.handleRequest(ctx)` is declared at `@hono/mcp/dist/index.d.ts:30-32`.
6. In POST handling, `@hono/mcp` reads `const authInfo = ctx.get("auth")`. See `@hono/mcp/dist/index.js:218-220`.
7. It passes that value into the SDK transport `onmessage` extra as `{ authInfo, requestInfo }`. See `@hono/mcp/dist/index.js:253-257`, `:278-281`, and `:294-297`.
8. SDK `Transport.onmessage` accepts `MessageExtraInfo`, which includes `authInfo`. See `@modelcontextprotocol/sdk/dist/esm/shared/transport.d.ts:73-79` and `@modelcontextprotocol/sdk/dist/esm/types.d.ts:7966-7974`.
9. SDK `Protocol.connect()` forwards transport extra into `_onrequest`. See `@modelcontextprotocol/sdk/dist/esm/shared/protocol.js:230-238`.
10. SDK `_onrequest()` copies `extra?.authInfo` into `fullExtra.authInfo`. See `@modelcontextprotocol/sdk/dist/esm/shared/protocol.js:318-356`.
11. `McpServer` tool execution passes `extra` into the handler. See `@modelcontextprotocol/sdk/dist/esm/server/mcp.js:230-238`.

Important limitation:

- `@hono/mcp` does not itself verify or set `AuthInfo`. Its `bearerAuth` export is a wrapper around Hono bearer auth defaults. The application must keep the v3 pattern of setting `c.set('auth', authInfo)` on successful verification.

## 6. `requestId` and `signal` availability in handler `extra`

Verdict: CONFIRMED.

Exact type evidence:

- `RequestHandlerExtra.signal: AbortSignal` is declared at `@modelcontextprotocol/sdk/dist/esm/shared/protocol.d.ts:173-177`.
- `RequestHandlerExtra.requestId: RequestId` is declared at `@modelcontextprotocol/sdk/dist/esm/shared/protocol.d.ts:191-194`.
- The same type includes `authInfo`, `sessionId`, `_meta`, `requestInfo`, and request-scoped send helpers at `@modelcontextprotocol/sdk/dist/esm/shared/protocol.d.ts:173-226`.

Runtime evidence:

- SDK creates an `AbortController` per request and stores `signal` in `fullExtra`. See `@modelcontextprotocol/sdk/dist/esm/shared/protocol.js:314-320`.
- SDK stores the JSON-RPC request id in `fullExtra.requestId`. See `@modelcontextprotocol/sdk/dist/esm/shared/protocol.js:349-350`.

Wrapper implication:

- `GovernedAdapterContext { authInfo, requestId, signal }` is supported by the SDK request-extra shape. `requestId` should use `String(extra.requestId)` if the wrapper wants a string-only audit id, because JSON-RPC ids may be string or number.

## 7. Installed versions and version-specific notes

Verdict: CONFIRMED versions, with a local install caveat.

Version evidence:

- `finance-mcp-v3/package.json:19-23` pins:
  - `@hono/mcp`: `0.3.0`
  - `@modelcontextprotocol/sdk`: `1.29.0`
  - `hono`: `^4.12.0`
- `finance-mcp-v3/package-lock.json:646-659` resolves `@hono/mcp` to `0.3.0`.
- `finance-mcp-v3/package-lock.json:746-766` resolves `@modelcontextprotocol/sdk` to `1.29.0`.
- `finance-mcp-v3/package-lock.json:2699-2707` resolves `hono` to `4.12.25`.
- `finance-mcp-v3/package-lock.json:661-664` resolves direct `@hono/node-server` to `2.0.5`.
- Exact tarball package metadata confirms `@hono/mcp` `0.3.0` at `@hono/mcp/package.json:1-7`, SDK `1.29.0` at `@modelcontextprotocol/sdk/package.json:1-7`, and Hono `4.12.25` at `hono/package.json:1-8`.

Local install caveat:

- There is no `finance-mcp-v3/node_modules` directory in the checkout at audit time. The source verified is the exact lockfile-resolved package tarball content, not an installed directory on disk.

Version-specific notes:

- `@hono/mcp@0.3.0` has `strictAcceptHeader?: boolean`, defaulting to non-strict compatibility mode. Its `.d.ts` says strict mode requires both `application/json` and `text/event-stream`, but false/default accepts looser headers. See `@hono/mcp/dist/index.d.ts:15-22`; runtime check at `@hono/mcp/dist/index.js:200-208`.
- The MCP 2025-06-18 Streamable HTTP spec says POST requests MUST include an `Accept` header listing both `application/json` and `text/event-stream`. If the shell wants strict spec compliance, instantiate `new StreamableHTTPTransport({ strictAcceptHeader: true })`; if it wants broad client compatibility, default false is intentional but less strict than the spec.

## Load-bearing risks

1. PARTIAL: Per-scope filtered lists are not a high-level `McpServer` feature.
   - Risk: the plan phrase "install FILTERED list handlers" is valid only if the wrapper deliberately uses low-level `mcp.server.setRequestHandler(...)`.
   - Wrapper must do instead: keep its own capability registry and install custom handlers for `tools/list`, `resources/list`, `resources/templates/list`, and `prompts/list`.

2. PARTIAL: `enabled` is global mutable state, not per-request visibility.
   - Risk: dynamic enable/disable for a caller would leak across concurrent callers.
   - Wrapper must do instead: leave registered capabilities enabled for dispatch and filter list results by `extra.authInfo?.scopes` inside custom list handlers.

3. PARTIAL: Resource templates have a separate list method and weaker high-level enabled enforcement.
   - Risk: filtering only `resources/list` will still expose templates through `resources/templates/list`; SDK template reads do not check `template.enabled`.
   - Wrapper must do instead: filter `resources/templates/list` explicitly and gate template reads inside the registered template read callback.

4. PARTIAL: AuthInfo propagation depends on app-set Hono context state.
   - Risk: `@hono/mcp` forwards `ctx.get("auth")`, but does not create it.
   - Wrapper must do instead: preserve the v3 `authMiddleware` pattern that calls `c.set('auth', authInfo)` before `transport.handleRequest(c)`, and deny by default when `extra.authInfo` is absent.

5. PARTIAL: `@hono/mcp@0.3.0` defaults to loose Streamable HTTP Accept handling.
   - Risk: default transport behavior differs from the strict 2025-06-18 spec Accept-header requirement.
   - Wrapper must do instead: choose explicitly between strict spec compliance with `strictAcceptHeader: true` and compatibility mode with the documented default.
