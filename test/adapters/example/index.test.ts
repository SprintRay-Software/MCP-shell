import { describe, expect, test } from 'vitest'
import { createExampleAdapter, exampleAdapter } from '../../../src/adapters/example/index.js'
import { createExampleStore } from '../../../src/adapters/example/store.js'
import type { GovernedAdapterContext } from '../../../src/core/types.js'

const ctx: GovernedAdapterContext = {
  principal: {
    subject: 'subject-1',
    clientId: 'client-1',
    scopes: new Set(['example:read', 'example:admin']),
  },
  requestId: 'request-1',
  signal: new AbortController().signal,
}

describe('example adapter', () => {
  test('declares the full governed adapter surface', () => {
    expect(exampleAdapter).toMatchObject({
      id: 'example',
      namespace: 'example',
      version: '0.1.0',
      declaredScopes: ['example:read', 'example:admin'],
    })
    expect(exampleAdapter.tools.map((tool) => tool.name)).toEqual(['example_ping'])
    expect(exampleAdapter.resources.map((resource) => resource.name)).toEqual(['example_status'])
    expect(exampleAdapter.resourceTemplates?.map((template) => template.name)).toEqual([
      'example_item',
    ])
    expect(exampleAdapter.prompts.map((prompt) => prompt.name)).toEqual(['example_summary'])
  })

  test('requires declared scopes on every capability', () => {
    const requirements = [
      ...exampleAdapter.tools,
      ...exampleAdapter.resources,
      ...(exampleAdapter.resourceTemplates ?? []),
      ...exampleAdapter.prompts,
    ].map((capability) => capability.requiredScopes)

    expect(requirements).toEqual([
      { allOf: ['example:read'] },
      { allOf: ['example:read'] },
      { allOf: ['example:read'] },
      { allOf: ['example:admin'] },
    ])
  })

  test('closes over the injected store for readiness and status resources', async () => {
    const store = createExampleStore()
    const adapter = createExampleAdapter(store)

    await expect(adapter.ready?.()).resolves.toBeUndefined()
    store.setReady?.(false)
    await expect(adapter.ready?.()).rejects.toThrow('example_store_not_ready')

    const result = await adapter.resources[0]?.read(new URL('example://status'), ctx)
    const content = result?.contents[0]

    expect(content && 'text' in content ? JSON.parse(content.text) : undefined).toMatchObject({
      adapter: 'example',
      ready: false,
      subject: 'subject-1',
      requestId: 'request-1',
    })
  })

  test('implements tool, resource template, and prompt handlers', async () => {
    const toolResult = await exampleAdapter.tools[0]?.handler({ echo: 'hello' }, ctx)
    const templateResult = await exampleAdapter.resourceTemplates?.[0]?.read(
      new URL('example://items/demo'),
      { id: 'demo' },
      ctx,
    )
    const promptResult = await exampleAdapter.prompts[0]?.get({ topic: 'adapter seams' }, ctx)

    expect(toolResult).toMatchObject({
      ok: true,
      echo: 'hello',
      subject: 'subject-1',
      requestId: 'request-1',
    })
    expect(templateResult?.contents[0]?.uri).toBe('example://items/demo')
    expect(promptResult?.messages[0]?.content).toMatchObject({
      type: 'text',
      text: 'Summarize adapter seams for subject-1.',
    })
  })
})
