import { describe, expect, test } from 'vitest'
import { createApp } from '../../src/app.js'
import { duplicateNameAdapter, settingsFixture } from '../support/fixtures.js'

describe('acceptance: duplicate-name-fails', () => {
  test.each([
    ['tool', 'invalid_adapter:duplicate_tool:fixture_ping'],
    ['prompt', 'invalid_adapter:duplicate_prompt:fixture_summary'],
    ['resource', 'invalid_adapter:duplicate_resource_uri:fixture://status'],
  ] as const)('rejects duplicate %s declarations before serving', (kind, message) => {
    expect(() => createApp(settingsFixture(), { adapter: duplicateNameAdapter(kind) })).toThrow(
      message,
    )
  })
})
