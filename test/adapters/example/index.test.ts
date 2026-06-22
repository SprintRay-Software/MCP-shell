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
    expect(exampleAdapter.tools.map((tool) => tool.name)).toEqual([
      'example_ping',
      'example_calculator',
    ])
    expect(exampleAdapter.resources.map((resource) => resource.name)).toEqual([
      'example_status',
      'example_universe',
    ])
    expect(exampleAdapter.resourceTemplates?.map((template) => template.name)).toEqual([
      'example_item',
    ])
    expect(exampleAdapter.prompts.map((prompt) => prompt.name)).toEqual([
      'example_summary',
      'example_calculator_prompt',
    ])
  })

  test('requires declared scopes on every capability', () => {
    const requirements = [
      ...exampleAdapter.tools,
      ...exampleAdapter.resources,
      ...(exampleAdapter.resourceTemplates ?? []),
      ...exampleAdapter.prompts,
    ].map((capability) => capability.requiredScopes)

    expect(requirements).toEqual([
      { allOf: ['example:read'] }, // example_ping
      { allOf: ['example:read'] }, // example_calculator
      { allOf: ['example:read'] }, // example_status
      { allOf: ['example:read'] }, // example_universe
      { allOf: ['example:read'] }, // example_item template
      { allOf: ['example:admin'] }, // example_summary
      { allOf: ['example:admin'] }, // example_calculator_prompt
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

  test('calculator tool evaluates each operation and guards divide-by-zero', async () => {
    const calculator = exampleAdapter.tools.find((tool) => tool.name === 'example_calculator')

    expect(await calculator?.handler({ op: 'add', left: 2, right: 3 }, ctx)).toMatchObject({
      result: 5,
    })
    expect(await calculator?.handler({ op: 'sub', left: 10, right: 4 }, ctx)).toMatchObject({
      result: 6,
    })
    expect(await calculator?.handler({ op: 'mul', left: 6, right: 7 }, ctx)).toMatchObject({
      result: 42,
    })
    expect(await calculator?.handler({ op: 'div', left: 9, right: 3 }, ctx)).toMatchObject({
      result: 3,
    })
    expect(() => calculator?.handler({ op: 'div', left: 1, right: 0 }, ctx)).toThrow(
      'division_by_zero',
    )
  })

  test('universe resource reveals the answer to everything', async () => {
    const universe = exampleAdapter.resources.find(
      (resource) => resource.name === 'example_universe',
    )
    const result = await universe?.read(new URL('example://universe'), ctx)
    const content = result?.contents[0]

    expect(content && 'text' in content ? content.text : undefined).toBe(
      'the meaning of the universe = 42',
    )
  })
})
