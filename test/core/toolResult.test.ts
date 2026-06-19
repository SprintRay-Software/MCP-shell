import { describe, expect, test } from 'vitest'
import { errorResult, isCallToolResult, toToolResult } from '../../src/core/toolResult.js'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'

describe('tool result normalization', () => {
  test('wraps plain values as JSON text content', () => {
    expect(toToolResult({ ok: true })).toEqual({
      content: [{ type: 'text', text: '{"ok":true}' }],
    })
  })

  test('passes through existing call tool results', () => {
    const result: CallToolResult = { content: [{ type: 'text', text: 'ok' }] }

    expect(toToolResult(result)).toBe(result)
    expect(isCallToolResult(result)).toBe(true)
  })

  test('builds error results', () => {
    expect(errorResult('forbidden', 'Forbidden')).toEqual({
      isError: true,
      content: [{ type: 'text', text: 'forbidden: Forbidden' }],
    })
  })

  test('handles circular values without throwing', () => {
    const value: { self?: unknown } = {}
    value.self = value

    expect(() => toToolResult(value)).not.toThrow()
    const content = toToolResult(value).content[0]

    expect(content?.type).toBe('text')
    expect(content && 'text' in content ? content.text : undefined).toBe('[object Object]')
  })
})
