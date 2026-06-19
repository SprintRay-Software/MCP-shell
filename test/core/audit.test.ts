import { describe, expect, test } from 'vitest'
import { auditEvent, auditRecord, redactValue } from '../../src/core/audit.js'
import type { GovernedPrincipal } from '../../src/core/types.js'

const principal: GovernedPrincipal = {
  subject: 'user-123',
  clientId: 'client-123',
  scopes: new Set(['example:read']),
}

describe('audit records', () => {
  test('maps principal fields and sorted required scopes', () => {
    const record = auditRecord(
      {
        kind: 'tool',
        capability: 'example_ping',
        principal,
        requiredScopes: { anyOf: ['example:write'], allOf: ['example:read'] },
        decision: 'allow',
        requestId: 'req-1',
        latencyMs: 12,
      },
      new Date('2026-01-01T00:00:00.000Z'),
    )

    expect(record).toMatchObject({
      event: 'mcp_capability_access',
      timestamp: '2026-01-01T00:00:00.000Z',
      subject: 'user-123',
      clientId: 'client-123',
      requiredScopes: ['example:read', 'example:write'],
    })
  })

  test('redacts sensitive nested keys and handles cycles', () => {
    const args: { authorization: string; nested: { apiKey: string }; self?: unknown } = {
      authorization: 'Bearer token',
      nested: { apiKey: 'secret' },
    }
    args.self = args

    expect(redactValue(args)).toEqual({
      authorization: '[Redacted]',
      nested: { apiKey: '[Redacted]' },
      self: '[Circular]',
    })
  })

  test('bounds deep values and converts unknown errors', () => {
    const deep = { a: { b: { c: { d: { e: { f: { g: 'stop' } } } } } } }
    const record = auditRecord({
      kind: 'resource',
      capability: 'example_status',
      principal: null,
      requiredScopes: { allOf: ['example:read'] },
      decision: 'error',
      requestId: 'req-2',
      latencyMs: 3,
      args: deep,
      error: { code: 'bad' },
    })

    expect(JSON.stringify(record.args)).toContain('[Truncated]')
    expect(record.error).toBe('{"code":"bad"}')
  })

  test('writes one JSON line and never throws when stdout fails', () => {
    const originalWrite = process.stdout.write
    const lines: string[] = []

    process.stdout.write = ((chunk: string | Uint8Array) => {
      lines.push(String(chunk))
      return true
    }) as typeof process.stdout.write

    try {
      auditEvent({
        kind: 'prompt',
        capability: 'example_summary',
        principal,
        requiredScopes: { allOf: ['example:prompt'] },
        decision: 'deny',
        requestId: 'req-3',
        latencyMs: 1,
        args: { token: 'secret' },
      })
    } finally {
      process.stdout.write = originalWrite
    }

    expect(lines).toHaveLength(1)
    expect(JSON.parse(lines[0] ?? '{}')).toMatchObject({
      event: 'mcp_capability_access',
      args: { token: '[Redacted]' },
    })

    process.stdout.write = (() => {
      throw new Error('stdout closed')
    }) as typeof process.stdout.write
    try {
      expect(() =>
        auditEvent({
          kind: 'tool',
          capability: 'example_ping',
          principal: null,
          requiredScopes: {},
          decision: 'deny',
          requestId: 'req-4',
          latencyMs: 1,
        }),
      ).not.toThrow()
    } finally {
      process.stdout.write = originalWrite
    }
  })
})
