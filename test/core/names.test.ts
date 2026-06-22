import { describe, expect, test } from 'vitest'
import {
  assertNamespaceOwnedCapabilityName,
  assertNamespaceOwnedScope,
  assertValidAdapterIdentity,
  capabilityNamePrefix,
  defaultScopePrefix,
} from '../../src/core/names.js'
import type { GovernedAdapter } from '../../src/core/types.js'

const adapter: GovernedAdapter = {
  id: 'example',
  namespace: 'example',
  version: '0.1.0',
  declaredScopes: ['example:read'],
  tools: [],
  resources: [],
  prompts: [],
}

describe('name ownership helpers', () => {
  test('builds the Phase 1 namespace and scope prefixes', () => {
    expect(capabilityNamePrefix('example')).toBe('example_')
    expect(defaultScopePrefix('example')).toBe('example:')
  })

  test('accepts valid adapter identity and owned names', () => {
    expect(() => assertValidAdapterIdentity(adapter)).not.toThrow()
    expect(() =>
      assertNamespaceOwnedCapabilityName('example_ping', 'example', 'tool'),
    ).not.toThrow()
    expect(() => assertNamespaceOwnedScope('example:read', adapter)).not.toThrow()
  })

  test('rejects unowned capability names and scopes', () => {
    const capabilityError = errorMessage(() =>
      assertNamespaceOwnedCapabilityName('ping', 'example', 'tool'),
    )
    const scopeError = errorMessage(() => assertNamespaceOwnedScope('other:read', adapter))

    expect(capabilityError).toMatch(/invalid_adapter:capability_name:tool:ping/)
    expect(capabilityError).toContain('(expected prefix "example_")')
    expect(scopeError).toMatch(/invalid_adapter:scope_prefix:other:read/)
    expect(scopeError).toContain('(expected prefix "example:")')
  })

  test('honors custom scope prefixes', () => {
    expect(() =>
      assertNamespaceOwnedScope('tenant:example:read', {
        ...adapter,
        scopePrefix: 'tenant:example:',
      }),
    ).not.toThrow()
  })
})

function errorMessage(fn: () => void): string {
  try {
    fn()
  } catch (error) {
    return (error as Error).message
  }
  throw new Error('expected_error')
}
