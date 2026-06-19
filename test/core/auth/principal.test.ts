import { describe, expect, expectTypeOf, test } from 'vitest'
import type { AuthInfo } from '@modelcontextprotocol/sdk/server/auth/types.js'
import type { GovernedPrincipal } from '../../../src/core/types.js'
import { principalFromAuthInfo } from '../../../src/core/auth/principal.js'

describe('principal construction', () => {
  test('uses claims subject before client id', () => {
    const principal = principalFromAuthInfo(
      authInfoFixture({
        clientId: 'client-1',
        scopes: ['example:read'],
        extra: { claims: { sub: 'user-1' } },
      }),
    )

    expect(principal).toMatchObject({
      subject: 'user-1',
      clientId: 'client-1',
    })
    expect(principal?.scopes).toBeInstanceOf(Set)
    expect([...Array.from(principal?.scopes ?? [])]).toEqual(['example:read'])
    expectTypeOf(principal).toEqualTypeOf<GovernedPrincipal | null>()
  })

  test('falls back to client id', () => {
    expect(
      principalFromAuthInfo(
        authInfoFixture({
          clientId: 'client-1',
          scopes: ['example:read', 'example:write'],
        }),
      ),
    ).toEqual({
      subject: 'client-1',
      clientId: 'client-1',
      scopes: new Set(['example:read', 'example:write']),
    })
  })

  test('omits empty client id while preserving subject fallback', () => {
    expect(principalFromAuthInfo(authInfoFixture({ clientId: '', scopes: [] }))).toEqual({
      subject: '',
      clientId: undefined,
      scopes: new Set(),
    })
  })

  test('returns null for missing auth info', () => {
    expect(principalFromAuthInfo(null)).toBeNull()
    expect(principalFromAuthInfo(undefined)).toBeNull()
  })
})

function authInfoFixture(overrides: Partial<AuthInfo> = {}): AuthInfo {
  return {
    token: 'redacted-token',
    clientId: 'client-1',
    scopes: [],
    ...overrides,
  }
}
