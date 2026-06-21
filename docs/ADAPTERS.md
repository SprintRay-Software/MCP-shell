# Adapter authoring

This doc owns the adapter seam. For Auth0 setup, deploy inputs, environments, or image publishing, link out instead of repeating those docs.

## What an adapter is
mcp-shell runs one `GovernedAdapter`: your code declares scopes and MCP capabilities, and the shell adds transport, Auth0/JWT auth, scope filtering, health routes, and audit flow.
The contract is `GovernedAdapter` in `src/core/types.ts:116-128`. The callback context is `GovernedAdapterContext` in `src/core/types.ts:31-36`: handlers receive `ctx.principal`, `ctx.authInfo`, `ctx.requestId`, and `ctx.signal`.
The worked example is `src/adapters/example/index.ts`.

## Adapter shape
```ts
import type { GovernedAdapter } from '../../core/types.js'

export const acmeAdapter: GovernedAdapter = {
  id: 'acme',
  namespace: 'acme',
  version: '0.1.0',
  declaredScopes: ['acme:read', 'acme:admin'],
  instructions: 'Acme adapter for governed MCP access.',
  ready: async () => undefined,
  tools: [pingTool],
  resources: [statusResource],
  resourceTemplates: [itemTemplate],
  prompts: [summaryPrompt],
}
```
`id`, `namespace`, `version`, `declaredScopes`, `instructions`, `ready()`, and the four capability arrays are the public seam (`src/core/types.ts:116-128`). `ready()` is optional and backs `/ready` through `src/app.ts:26-29`.
Capability names must belong to the namespace: the default capability prefix is `${namespace}_` (`src/core/names.ts:20-35`). The example uses `example_ping`, `example_status`, `example_item`, and `example_summary` (`src/adapters/example/index.ts:13-17`, `src/adapters/example/index.ts:81-87`, `src/adapters/example/index.ts:104-110`, `src/adapters/example/index.ts:33-37`).

## Scope model
Declare every scope the adapter can use in `declaredScopes`. By default, each scope must start with `${namespace}:`; `scopePrefix` can override that prefix (`src/core/names.ts:24-42`).
Every capability has `requiredScopes`. Startup collects all capability scopes and rejects any scope that is not present in `declaredScopes` with `invalid_adapter:undeclared_scope:<scope>` (`src/core/capabilityRegistry.ts:59-65`). Declared scopes are also checked for namespace ownership and duplicates (`src/core/capabilityRegistry.ts:94-100`).
`ScopeRequirement` has `allOf` and `anyOf` (`src/core/types.ts:20-23`). `allOf` requires every listed scope. `anyOf` requires at least one listed scope. If both are present, both clauses must pass (`src/core/authorization.ts:21-40`).

## Tool
Tool capabilities use `handler(args, ctx)` (`src/core/types.ts:51-65`). The example tool is `src/adapters/example/index.ts:13-31`.
```ts
import { z } from 'zod'
import type { ToolCapability } from '../../core/types.js'

const pingInput = z.object({ echo: z.string().optional() })

const pingTool: ToolCapability<typeof pingInput> = {
  name: 'acme_ping',
  requiredScopes: { allOf: ['acme:read'] },
  inputSchema: pingInput,
  handler: async (args, ctx) => ({
    ok: !ctx.signal.aborted,
    echo: args.echo ?? 'pong',
    subject: ctx.principal?.subject ?? null,
    requestId: ctx.requestId,
  }),
}
```

## Resource
Resource capabilities use `read(uri, ctx)` (`src/core/types.ts:72-82`). The example static resource is `src/adapters/example/index.ts:80-101`.
```ts
import type { ResourceCapability } from '../../core/types.js'

const statusResource: ResourceCapability = {
  name: 'acme_status',
  uri: 'acme://status',
  mimeType: 'application/json',
  requiredScopes: { allOf: ['acme:read'] },
  read: (uri, ctx) => ({
    contents: [{
      uri: uri.href,
      mimeType: 'application/json',
      text: JSON.stringify({ subject: ctx.principal?.subject ?? null, requestId: ctx.requestId }),
    }],
  }),
}
```

## Resource template
Resource template capabilities use optional `list(ctx)` and required `read(uri, variables, ctx)` (`src/core/types.ts:84-98`). The example template is `src/adapters/example/index.ts:103-135`.
```ts
import type { ResourceTemplateCapability } from '../../core/types.js'

const itemTemplate: ResourceTemplateCapability = {
  name: 'acme_item',
  uriTemplate: 'acme://items/{id}',
  mimeType: 'application/json',
  requiredScopes: { anyOf: ['acme:read', 'acme:admin'] },
  list: async (ctx) => ({
    resources: [{ name: 'acme_demo_item', uri: 'acme://items/demo' }],
  }),
  read: (uri, variables, ctx) => ({
    contents: [{
      uri: uri.href,
      mimeType: 'application/json',
      text: JSON.stringify({
        id: String(variables.id ?? ''),
        subject: ctx.principal?.subject ?? null,
        requestId: ctx.requestId,
      }),
    }],
  }),
}
```

## Prompt
Prompt capabilities use `get(args, ctx)` (`src/core/types.ts:100-112`). The example prompt is `src/adapters/example/index.ts:33-60`.
```ts
import { z } from 'zod'
import type { PromptCapability } from '../../core/types.js'

const summaryArgs = { topic: z.string().optional() }

const summaryPrompt: PromptCapability<typeof summaryArgs> = {
  name: 'acme_summary',
  requiredScopes: { allOf: ['acme:admin'] },
  arguments: [{ name: 'topic', required: false }],
  argsSchema: summaryArgs,
  get: (args, ctx) => ({
    messages: [{
      role: 'user',
      content: { type: 'text', text: `Summarize ${args?.topic ?? 'Acme'} for ${ctx.principal?.subject ?? 'the caller'}.` },
    }],
  }),
}
```

## Wiring
Create your adapter under `src/adapters/<namespace>/index.ts`. Then replace the example import and fallback in `src/app.ts`: it currently imports `exampleAdapter` (`src/app.ts:2`) and uses `deps.adapter ?? exampleAdapter` (`src/app.ts:18-24`). `src/server.ts` calls `createApp(settings)` with no adapter override (`src/server.ts:5-8`), so the production adapter is selected by source code.
This is a code change that requires a rebuild, not an environment switch. Run `npm run build` and `npm test` before publishing a new image (`package.json:10-15`). For image publishing, use [deploy/IMAGE.md](../deploy/IMAGE.md).

## Checklist before deploy
- `declaredScopes` contains every scope used by `requiredScopes`.
- Scope names match the namespace prefix rule, or your explicit `scopePrefix`.
- Capability names start with `${namespace}_`.
- Auth0 API permissions match `declaredScopes` exactly: [deploy/AUTH0.md](../deploy/AUTH0.md).
- Build and publish the adapter image from this source tree: [deploy/IMAGE.md](../deploy/IMAGE.md).
