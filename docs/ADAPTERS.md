# Adapter authoring

This doc owns the adapter seam. For Auth0 setup, deploy inputs, environments, or image publishing, link out instead of repeating those docs.

## What an adapter is
mcp-shell runs one `GovernedAdapter`: your code declares scopes and MCP capabilities, and the shell adds transport, Auth0/JWT auth, scope filtering, health routes, and audit flow.
The contract is `GovernedAdapter` in `src/core/types.ts:116-128`. The callback context is `GovernedAdapterContext` in `src/core/types.ts:31-36`: handlers receive `ctx.principal`, `ctx.authInfo`, `ctx.requestId`, and `ctx.signal`.
The worked example is `src/adapters/example/index.ts`.

## Wiring
Create your adapter under `src/adapters/<namespace>/index.ts`, then edit only `src/adapter.ts`:

```ts
export { acmeAdapter as adapter } from './adapters/acme/index.js'
```

This is a code change that requires a rebuild, not an environment switch. `src/server.ts` imports that single `adapter`, runs the servable-adapter guard, and passes it to `createApp(settings, { adapter })`.
`createApp()` still keeps the bundled example adapter as its default for tests and in-process harnesses.

The bundled example adapter is blocked outside `environment=local` unless `MCP_SHELL_ALLOW_EXAMPLE_ADAPTER=true` is set. That flag is for deliberate demos, not production.
It also demonstrates structured output (`example_echo_structured`), stateful store read-back (`example_counter_increment` and `example_counter`), external HTTP with an offline default (`example_egress_ip`, which reports the NAT egress IP when live), a `runtime_secrets`-backed tool (`example_secret_weather`), and scope denial (`example_admin_probe`).

## Complete adapter example
Copy this into `src/adapters/acme/index.ts`, then wire it from `src/adapter.ts`.

```ts
import { z } from 'zod'
import type {
  GovernedAdapter,
  PromptCapability,
  ResourceCapability,
  ResourceTemplateCapability,
  ToolCapability,
} from '../../core/index.js'

const echoInput = z.object({
  message: z.string(),
})

const helpArgs = {
  topic: z.string().optional(),
}

const echoTool: ToolCapability<typeof echoInput> = {
  name: 'acme_echo',
  title: 'Acme Echo',
  description: 'Echoes a message for adapter verification.',
  requiredScopes: { allOf: ['acme:read'] },
  inputSchema: echoInput,
  handler: (args, ctx) => ({
    message: args.message,
    subject: ctx.principal?.subject ?? null,
    requestId: ctx.requestId,
  }),
}

const thingResource: ResourceCapability = {
  name: 'acme_thing',
  title: 'Acme Thing',
  uri: 'acme://thing',
  mimeType: 'application/json',
  requiredScopes: { allOf: ['acme:read'] },
  read: (uri, ctx) => ({
    contents: [
      {
        uri: uri.href,
        mimeType: 'application/json',
        text: JSON.stringify({
          ok: true,
          subject: ctx.principal?.subject ?? null,
          requestId: ctx.requestId,
        }),
      },
    ],
  }),
}

const itemTemplate: ResourceTemplateCapability = {
  name: 'acme_item',
  title: 'Acme Item',
  uriTemplate: 'acme://items/{id}',
  mimeType: 'application/json',
  requiredScopes: { allOf: ['acme:read'] },
  list: () => ({
    resources: [{ name: 'acme_demo_item', uri: 'acme://items/demo' }],
  }),
  read: (uri, variables, ctx) => ({
    contents: [
      {
        uri: uri.href,
        mimeType: 'application/json',
        text: JSON.stringify({
          id: String(variables.id ?? ''),
          subject: ctx.principal?.subject ?? null,
          requestId: ctx.requestId,
        }),
      },
    ],
  }),
}

const helpPrompt: PromptCapability<typeof helpArgs> = {
  name: 'acme_help',
  title: 'Acme Help',
  description: 'Explains how to use the Acme adapter.',
  requiredScopes: { allOf: ['acme:admin'] },
  arguments: [{ name: 'topic', description: 'Optional help topic.', required: false }],
  argsSchema: helpArgs,
  get: (args, ctx) => ({
    messages: [
      {
        role: 'user',
        content: {
          type: 'text',
          text: `Explain ${args?.topic ?? 'the Acme adapter'} for ${
            ctx.principal?.subject ?? 'the caller'
          }.`,
        },
      },
    ],
  }),
}

export const acmeAdapter: GovernedAdapter = {
  id: 'acme',
  namespace: 'acme',
  version: '0.1.0',
  declaredScopes: ['acme:read', 'acme:admin'],
  instructions: 'Acme adapter for governed MCP access.',
  tools: [echoTool],
  resources: [thingResource],
  resourceTemplates: [itemTemplate],
  prompts: [helpPrompt],
}
```

## Shape rules
Capability names must belong to the namespace: the default capability prefix is `${namespace}_`. Scope names must start with `${namespace}:` unless the adapter sets `scopePrefix`.
Every capability has `requiredScopes`; every used scope must be declared in `declaredScopes`.

`ScopeRequirement` has `allOf` and `anyOf` (`src/core/types.ts:20-23`). `allOf` requires every listed scope. `anyOf` requires at least one listed scope. If both are present, both clauses must pass.

Tools may use `z.object(...)` or a raw Zod shape object for `inputSchema` and `outputSchema`.
Prompts use a raw shape object for `argsSchema`; keep prompt `arguments` in sync with `argsSchema` because `arguments` is the client-facing metadata.

## Example references
The example adapter declares scopes at `src/adapters/example/index.ts:5`, tool schemas at `src/adapters/example/index.ts:6-16`, tools at `src/adapters/example/index.ts:18-66`, prompts at `src/adapters/example/index.ts:68-114`, fixed resources at `src/adapters/example/index.ts:134-173`, the resource template at `src/adapters/example/index.ts:174-205`, and the exported adapter at `src/adapters/example/index.ts:125-211`.

## Unit testing
Use `validateAdapter()` from `src/core/capabilityRegistry.ts`, exported by `src/core/index.ts`, to fail fast in adapter tests:

```ts
import { describe, expect, test } from 'vitest'
import { validateAdapter } from '../../src/core/index.js'
import { acmeAdapter } from '../../src/adapters/acme/index.js'

describe('acme adapter', () => {
  test('declares a valid governed adapter', () => {
    expect(() => validateAdapter(acmeAdapter)).not.toThrow()
  })
})
```

## Checklist before deploy
- `src/adapter.ts` exports your adapter as `adapter`.
- `declaredScopes` contains every scope used by `requiredScopes`.
- Scope names match the namespace prefix rule, or your explicit `scopePrefix`.
- Capability names start with `${namespace}_`.
- Auth0 API permissions match `declaredScopes` exactly: [deploy/AUTH0.md](../deploy/AUTH0.md).
- Run `npm run build`, `npm test`, and `npm run verify:adapter` before publishing.
- Build and publish the adapter image from this source tree: [deploy/IMAGE.md](../deploy/IMAGE.md).
