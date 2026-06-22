import { describe, expect, test } from 'vitest'
import { adapter } from '../src/adapter.js'
import { exampleAdapter } from '../src/adapters/example/index.js'

describe('adapter entrypoint', () => {
  test('exports the selected server adapter', () => {
    expect(adapter).toBe(exampleAdapter)
  })
})
