import { expect, expectTypeOf, test } from 'vitest'
import { z } from 'zod'
import type {
  GovernedAdapter,
  GovernedAdapterContext,
  ToolCapability,
} from '../../src/core/types.js'

test('GovernedAdapter compiles with the full leaf contract surface', async () => {
  const inputSchema = { message: z.string() }
  const tool: ToolCapability<typeof inputSchema> = {
    name: 'example_ping',
    requiredScopes: { allOf: ['example:tool:read'] },
    inputSchema,
    handler: async (args, ctx) => {
      expectTypeOf(args).toEqualTypeOf<{ message: string }>()
      expectTypeOf(ctx).toEqualTypeOf<GovernedAdapterContext>()
      return { ok: true, message: args.message }
    },
  }

  const adapter: GovernedAdapter = {
    id: 'example',
    namespace: 'example',
    version: '0.1.0',
    declaredScopes: ['example:tool:read', 'example:resource:read', 'example:prompt:read'],
    tools: [tool],
    resources: [
      {
        name: 'example_status',
        uri: 'mcp-shell://example/status',
        requiredScopes: { anyOf: ['example:resource:read'] },
        read: (uri) => ({ contents: [{ uri: uri.href, text: 'ok' }] }),
      },
    ],
    resourceTemplates: [
      {
        name: 'example_item',
        uriTemplate: 'mcp-shell://example/items/{id}',
        requiredScopes: { anyOf: ['example:resource:read'] },
        read: (uri, variables) => ({
          contents: [{ uri: uri.href, text: String(variables.id) }],
        }),
      },
    ],
    prompts: [
      {
        name: 'example_summary',
        requiredScopes: { allOf: ['example:prompt:read'] },
        arguments: [{ name: 'topic', required: true }],
        get: () => ({
          messages: [{ role: 'user', content: { type: 'text', text: 'Summarize status' } }],
        }),
      },
    ],
    ready: async () => {},
  }

  expect(adapter.namespace).toBe('example')
  expect(adapter.resourceTemplates).toHaveLength(1)
})
