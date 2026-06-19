import { describe, expect, test } from 'vitest'
import { evaluateScopes, explainDenial, satisfiesScopes } from '../../src/core/authorization.js'

describe('scope authorization', () => {
  test('denies missing and empty requirements by default', () => {
    const scopes = new Set(['example:read'])

    expect(satisfiesScopes(scopes, {})).toBe(false)
    expect(satisfiesScopes(scopes, { anyOf: [] })).toBe(false)
    expect(satisfiesScopes(scopes, { allOf: [] })).toBe(false)
  })

  test('requires every allOf scope', () => {
    const scopes = new Set(['example:read'])

    expect(satisfiesScopes(scopes, { allOf: ['example:read'] })).toBe(true)
    expect(satisfiesScopes(scopes, { allOf: ['example:read', 'example:write'] })).toBe(false)
  })

  test('accepts any matching anyOf scope', () => {
    const scopes = new Set(['example:read'])

    expect(satisfiesScopes(scopes, { anyOf: ['example:write', 'example:read'] })).toBe(true)
    expect(satisfiesScopes(scopes, { anyOf: ['example:write'] })).toBe(false)
  })

  test('requires allOf and anyOf clauses when both are present', () => {
    const scopes = new Set(['example:read', 'example:admin'])

    expect(
      satisfiesScopes(scopes, {
        allOf: ['example:read'],
        anyOf: ['example:admin', 'example:write'],
      }),
    ).toBe(true)
    expect(
      satisfiesScopes(scopes, {
        allOf: ['example:read', 'example:write'],
        anyOf: ['example:admin'],
      }),
    ).toBe(false)
  })

  test('reports missing scopes without echoing caller credentials', () => {
    const decision = evaluateScopes(new Set(['token-secret-value']), {
      allOf: ['example:write'],
      anyOf: ['example:admin'],
    })
    const denial = explainDenial(new Set(['token-secret-value']), {
      allOf: ['example:write'],
      anyOf: ['example:admin'],
    })

    expect(decision).toMatchObject({
      allowed: false,
      missingAllOf: ['example:write'],
      missingAnyOf: ['example:admin'],
    })
    expect(denial).toContain('example:write')
    expect(denial).toContain('example:admin')
    expect(denial).not.toContain('token-secret-value')
  })
})
