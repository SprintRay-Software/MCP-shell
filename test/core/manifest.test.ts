import { describe, expect, test } from 'vitest'
import { createCapabilityRegistry } from '../../src/core/capabilityRegistry.js'
import { launchedScopes, scopesFromRequirement } from '../../src/core/manifest.js'
import type { GovernedAdapter } from '../../src/core/types.js'

describe('manifest scopes', () => {
  test('returns stable unique scopes from adapters and registries', () => {
    const adapter: GovernedAdapter = {
      id: 'example',
      namespace: 'example',
      version: '0.1.0',
      declaredScopes: ['example:a', 'example:b', 'example:c'],
      tools: [
        {
          name: 'example_tool',
          requiredScopes: { allOf: ['example:b'], anyOf: ['example:a'] },
          handler: () => ({ ok: true }),
        },
      ],
      resources: [
        {
          name: 'example_resource',
          uri: 'mcp-shell://example/resource',
          requiredScopes: { allOf: ['example:c'] },
          read: (uri) => ({ contents: [{ uri: uri.href, text: 'ok' }] }),
        },
      ],
      resourceTemplates: [],
      prompts: [],
    }
    const registry = createCapabilityRegistry(adapter)

    expect(launchedScopes(adapter)).toEqual(['example:a', 'example:b', 'example:c'])
    expect(launchedScopes(registry)).toEqual(['example:a', 'example:b', 'example:c'])
  })

  test('sorts and deduplicates requirement scopes', () => {
    expect(
      scopesFromRequirement({ anyOf: ['example:b', 'example:a'], allOf: ['example:a'] }),
    ).toEqual(['example:a', 'example:b'])
  })
})
