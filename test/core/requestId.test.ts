import { expect, test } from 'vitest'
import { newRequestId } from '../../src/core/requestId.js'

test('newRequestId returns unique UUID-shaped strings', () => {
  const first = newRequestId()
  const second = newRequestId()

  expect(first).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  expect(second).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  expect(first).not.toBe(second)
})
