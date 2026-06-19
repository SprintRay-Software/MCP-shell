import { describe, expect, test } from 'vitest'
import { z } from 'zod'
import {
  createCapabilityRegistry,
  validateAdapter,
  visibleCapabilities,
} from '../../src/core/capabilityRegistry.js'
import type { GovernedAdapter, GovernedPrincipal } from '../../src/core/types.js'

const scopedPrincipal: GovernedPrincipal = {
  subject: 'subject-1',
  scopes: new Set(['example:tool:read', 'example:resource:read', 'example:prompt:read']),
}

describe('capability registry', () => {
  test('builds validated maps and sorted unique scopes', () => {
    const registry = createCapabilityRegistry(exampleAdapter())

    expect(registry.tools.has('example_ping')).toBe(true)
    expect(registry.resourcesByUri.has('mcp-shell://example/status')).toBe(true)
    expect(registry.resourceTemplates).toHaveLength(1)
    expect(registry.prompts.has('example_summary')).toBe(true)
    expect(registry.scopes).toEqual([
      'example:prompt:read',
      'example:resource:read',
      'example:tool:read',
    ])
  })

  test('rejects duplicate names and fixed resource URIs', () => {
    const duplicateTool = exampleAdapter({
      tools: [...exampleAdapter().tools, exampleAdapter().tools[0]!],
    })
    const duplicateUri = exampleAdapter({
      resources: [...exampleAdapter().resources, exampleAdapter().resources[0]!],
    })

    expect(() => validateAdapter(duplicateTool)).toThrow(
      'invalid_adapter:duplicate_tool:example_ping',
    )
    expect(() => validateAdapter(duplicateUri)).toThrow(
      'invalid_adapter:duplicate_resource_uri:mcp-shell://example/status',
    )
  })

  test('rejects empty, undeclared, and foreign scope requirements', () => {
    expect(() =>
      validateAdapter(
        exampleAdapter({
          tools: [{ ...exampleAdapter().tools[0]!, requiredScopes: {} }],
        }),
      ),
    ).toThrow('invalid_adapter:empty_scope_requirement:tool:example_ping')

    expect(() =>
      validateAdapter(
        exampleAdapter({
          tools: [
            { ...exampleAdapter().tools[0]!, requiredScopes: { allOf: ['example:tool:write'] } },
          ],
        }),
      ),
    ).toThrow('invalid_adapter:undeclared_scope:example:tool:write')

    expect(() =>
      validateAdapter(
        exampleAdapter({
          declaredScopes: ['example:tool:read', 'other:read'],
        }),
      ),
    ).toThrow('invalid_adapter:scope_prefix:other:read')
  })

  test('rejects non-owned capability names', () => {
    expect(() =>
      validateAdapter(
        exampleAdapter({
          tools: [{ ...exampleAdapter().tools[0]!, name: 'other_ping' }],
        }),
      ),
    ).toThrow('invalid_adapter:capability_name:tool:other_ping')
  })

  test('filters visible capabilities by principal scopes', () => {
    const registry = createCapabilityRegistry(exampleAdapter())
    const underScoped: GovernedPrincipal = {
      subject: 'subject-2',
      scopes: new Set(['example:tool:read']),
    }

    expect(visibleCapabilities(registry, null)).toEqual({
      tools: [],
      resources: [],
      resourceTemplates: [],
      prompts: [],
    })
    expect(visibleCapabilities(registry, underScoped).tools.map((tool) => tool.name)).toEqual([
      'example_ping',
    ])
    expect(
      visibleCapabilities(registry, scopedPrincipal).prompts.map((prompt) => prompt.name),
    ).toEqual(['example_summary'])
  })
})

function exampleAdapter(overrides: Partial<GovernedAdapter> = {}): GovernedAdapter {
  const inputSchema = { message: z.string() }

  return {
    id: 'example',
    namespace: 'example',
    version: '0.1.0',
    declaredScopes: ['example:tool:read', 'example:resource:read', 'example:prompt:read'],
    tools: [
      {
        name: 'example_ping',
        requiredScopes: { allOf: ['example:tool:read'] },
        inputSchema,
        handler: (args) => ({ ok: true, message: args.message }),
      },
    ],
    resources: [
      {
        name: 'example_status',
        uri: 'mcp-shell://example/status',
        requiredScopes: { allOf: ['example:resource:read'] },
        read: (uri) => ({ contents: [{ uri: uri.href, text: 'ok' }] }),
      },
    ],
    resourceTemplates: [
      {
        name: 'example_item',
        uriTemplate: 'mcp-shell://example/items/{id}',
        requiredScopes: { allOf: ['example:resource:read'] },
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
    ...overrides,
  }
}
