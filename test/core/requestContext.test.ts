import { describe, expect, test } from 'vitest'
import {
  contextFromExtra,
  headerValue,
  requestIdFromExtra,
  scopesFromContext,
  type GovernedRequestExtra,
} from '../../src/core/requestContext.js'
import type { GovernedAdapter } from '../../src/core/types.js'

describe('request context', () => {
  test('builds principal, request id, and signal from SDK extra', () => {
    const abortController = new AbortController()
    const extra = requestExtra({
      signal: abortController.signal,
      requestId: 42,
      requestInfo: { headers: { 'X-Request-ID': 'edge-req-1' } },
      authInfo: {
        token: 'token',
        clientId: 'client-1',
        scopes: ['example:tool:read'],
        extra: { claims: { sub: 'user-1' } },
      },
    })

    const ctx = contextFromExtra(adapter, extra)

    expect(ctx.requestId).toBe('edge-req-1')
    expect(ctx.signal).toBe(abortController.signal)
    expect(ctx.principal?.subject).toBe('user-1')
    expect([...scopesFromContext(ctx)]).toEqual(['example:tool:read'])
  })

  test('falls back to JSON-RPC request id and reads headers case-insensitively', () => {
    const extra = requestExtra({
      requestId: 'rpc-1',
      requestInfo: { headers: { accept: ['application/json'] } },
    })

    expect(requestIdFromExtra(extra)).toBe('rpc-1')
    expect(headerValue(extra, 'ACCEPT')).toBe('application/json')
  })
})

const adapter: GovernedAdapter = {
  id: 'example',
  namespace: 'example',
  version: '0.1.0',
  declaredScopes: [],
  tools: [],
  resources: [],
  prompts: [],
}

function requestExtra(overrides: Partial<GovernedRequestExtra>): GovernedRequestExtra {
  return {
    signal: new AbortController().signal,
    requestId: 'rpc-default',
    sendNotification: async () => {},
    sendRequest: async () => {
      throw new Error('unexpected sendRequest')
    },
    ...overrides,
  }
}
