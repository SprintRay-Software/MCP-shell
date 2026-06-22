import { describe, expect, test, vi } from 'vitest'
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
      'example_echo_structured',
      'example_counter_increment',
      'example_utc_now',
      'example_secret_weather',
      'example_admin_probe',
    ])
    expect(exampleAdapter.resources.map((resource) => resource.name)).toEqual([
      'example_status',
      'example_universe',
    ])
    expect(exampleAdapter.resourceTemplates?.map((template) => template.name)).toEqual([
      'example_item',
      'example_counter',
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
      { allOf: ['example:read'] }, // example_echo_structured
      { allOf: ['example:read'] }, // example_counter_increment
      { allOf: ['example:read'] }, // example_utc_now
      { allOf: ['example:read'] }, // example_secret_weather
      { allOf: ['example:admin'] }, // example_admin_probe
      { allOf: ['example:read'] }, // example_status
      { allOf: ['example:read'] }, // example_universe
      { allOf: ['example:read'] }, // example_item template
      { allOf: ['example:read'] }, // example_counter template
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

  test('structured echo returns content and structuredContent', async () => {
    const echo = exampleAdapter.tools.find((tool) => tool.name === 'example_echo_structured')

    expect(await echo?.handler({ text: 'hello', uppercase: true }, ctx)).toMatchObject({
      content: [{ type: 'text', text: 'HELLO' }],
      structuredContent: {
        original: 'hello',
        transformed: 'HELLO',
        length: 5,
      },
    })
  })

  test('counter increment is readable through the injected store resource template', async () => {
    const store = createExampleStore()
    const adapter = createExampleAdapter(store)
    const increment = adapter.tools.find((tool) => tool.name === 'example_counter_increment')
    const counter = adapter.resourceTemplates?.find(
      (template) => template.name === 'example_counter',
    )

    expect(await increment?.handler({ name: 'alpha', by: 3 }, ctx)).toEqual({
      name: 'alpha',
      value: 3,
    })

    const result = await counter?.read(new URL('example://counters/alpha'), { name: 'alpha' }, ctx)
    const content = result?.contents[0]

    expect(content && 'text' in content ? JSON.parse(content.text) : undefined).toEqual({
      name: 'alpha',
      value: 3,
    })
  })

  test('utc_now defaults offline and uses injected fetchJson only when live HTTP is enabled', async () => {
    const offlineFetchJson = vi.fn()
    const offlineAdapter = createExampleAdapter(createExampleStore(), {
      fetchJson: offlineFetchJson,
      env: {},
    })
    const offlineUtcNow = offlineAdapter.tools.find((tool) => tool.name === 'example_utc_now')

    await expect(offlineUtcNow?.handler({}, ctx)).resolves.toEqual({
      source: 'offline',
      utc: '1970-01-01T00:00:00.000Z',
    })
    expect(offlineFetchJson).not.toHaveBeenCalled()

    const liveFetchJson = vi.fn().mockResolvedValue({
      utc_datetime: '2026-06-21T23:52:00.000Z',
    })
    const liveAdapter = createExampleAdapter(createExampleStore(), {
      fetchJson: liveFetchJson,
      env: { EXAMPLE_LIVE_HTTP: 'true' },
    })
    const liveUtcNow = liveAdapter.tools.find((tool) => tool.name === 'example_utc_now')

    await expect(liveUtcNow?.handler({}, ctx)).resolves.toEqual({
      source: 'live',
      utc: '2026-06-21T23:52:00.000Z',
    })
    expect(liveFetchJson).toHaveBeenCalledWith('https://worldtimeapi.org/api/timezone/Etc/UTC', {
      signal: ctx.signal,
    })
  })

  test('secret_weather skips HTTP without a key and uses injected env when configured', async () => {
    const offlineFetchJson = vi.fn()
    const offlineAdapter = createExampleAdapter(createExampleStore(), {
      fetchJson: offlineFetchJson,
      env: {},
    })
    const offlineWeather = offlineAdapter.tools.find(
      (tool) => tool.name === 'example_secret_weather',
    )

    await expect(offlineWeather?.handler({ city: 'Los Angeles' }, ctx)).resolves.toEqual({
      configured: false,
      source: 'offline',
      city: 'Los Angeles',
      weather: null,
    })
    expect(offlineFetchJson).not.toHaveBeenCalled()

    const liveFetchJson = vi.fn().mockResolvedValue({ temp: 24 })
    const liveAdapter = createExampleAdapter(createExampleStore(), {
      fetchJson: liveFetchJson,
      env: { DEMO_API_KEY: 'demo-secret' },
    })
    const liveWeather = liveAdapter.tools.find((tool) => tool.name === 'example_secret_weather')
    const result = await liveWeather?.handler({ city: 'Los Angeles' }, ctx)

    expect(result).toEqual({
      configured: true,
      source: 'live',
      city: 'Los Angeles',
      tempC: 24,
    })
    expect(JSON.stringify(result)).not.toContain('demo-secret')
    expect(liveFetchJson).toHaveBeenCalledWith(
      'https://api.api-ninjas.com/v1/weather?city=Los%20Angeles',
      {
        headers: { 'X-Api-Key': 'demo-secret' },
        signal: ctx.signal,
      },
    )
  })

  test('admin probe omits token-like input from the result', async () => {
    const probe = exampleAdapter.tools.find((tool) => tool.name === 'example_admin_probe')
    const result = await probe?.handler({ action: 'preview', token: 'secret-token' }, ctx)

    expect(result).toEqual({
      ok: true,
      action: 'preview',
      subject: 'subject-1',
    })
    expect(JSON.stringify(result)).not.toContain('secret-token')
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
