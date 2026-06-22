import { describe, expect, test } from 'vitest'
import { exampleAdapter } from '../../src/adapters/example/index.js'
import { assertServableAdapter } from '../../src/core/guard.js'
import { settingsFixture } from '../support/fixtures.js'

describe('servable adapter guard', () => {
  test('rejects the bundled example adapter outside local unless explicitly allowed', () => {
    expect(() =>
      assertServableAdapter(
        exampleAdapter,
        settingsFixture({ environment: 'prod', allowExampleAdapter: false }),
      ),
    ).toThrow(
      'refusing_to_serve_example_adapter: the bundled example adapter must not run in environment=prod. Wire your own adapter in src/adapter.ts, or set MCP_SHELL_ALLOW_EXAMPLE_ADAPTER=true for a deliberate demo.',
    )
  })

  test('allows the example adapter locally or when deliberately enabled', () => {
    expect(() =>
      assertServableAdapter(
        exampleAdapter,
        settingsFixture({ environment: 'local', allowExampleAdapter: false }),
      ),
    ).not.toThrow()

    expect(() =>
      assertServableAdapter(
        exampleAdapter,
        settingsFixture({ environment: 'prod', allowExampleAdapter: true }),
      ),
    ).not.toThrow()
  })
})
