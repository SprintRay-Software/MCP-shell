import { describe, expect, test } from 'vitest'
import { createExampleStore } from '../../../src/adapters/example/store.js'

describe('example store', () => {
  test('reports in-memory status and readiness', async () => {
    const store = createExampleStore()

    await expect(store.ready()).resolves.toBeUndefined()
    expect(store.status()).toEqual({ adapter: 'example', ready: true, items: 1 })
  })

  test('supports a test-only readiness toggle', async () => {
    const store = createExampleStore()

    store.setReady?.(false)

    await expect(store.ready()).rejects.toThrow('example_store_not_ready')
    expect(store.status()).toMatchObject({ ready: false })
  })
})
