import { describe, expect, test } from 'vitest'
import { createApp } from '../../src/app.js'
import { settingsFixture, undeclaredScopeAdapter } from '../support/fixtures.js'

describe('acceptance: undeclared-scope-fails-startup', () => {
  test('rejects adapter capabilities requiring scopes outside declarations before serving', () => {
    const error = startupError()

    expect(error).toBeInstanceOf(Error)
    expect((error as Error).message).toBe('invalid_adapter:undeclared_scope:fixture:tool:write')
    expect((error as Error).message).not.toMatch(/token|secret/i)
  })
})

function startupError(): unknown {
  try {
    createApp(settingsFixture(), { adapter: undeclaredScopeAdapter() })
    return null
  } catch (error) {
    return error
  }
}
