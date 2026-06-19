import { describe, expect, test } from 'vitest'
import { bool, int, optionalString, requiredString } from '../../../src/core/config/env.js'

describe('env parsing helpers', () => {
  test('returns defaults for missing or blank optional strings', () => {
    expect(optionalString({}, 'NAME', 'default')).toBe('default')
    expect(optionalString({ NAME: '   ' }, 'NAME', 'default')).toBe('default')
    expect(optionalString({ NAME: 'value' }, 'NAME', 'default')).toBe('value')
  })

  test('requires non-blank strings', () => {
    expect(requiredString({ NAME: 'value' }, 'NAME')).toBe('value')
    expect(() => requiredString({}, 'NAME')).toThrow('missing_required_env:NAME')
    expect(() => requiredString({ NAME: '' }, 'NAME')).toThrow('missing_required_env:NAME')
  })

  test('parses known truthy bool values', () => {
    for (const value of ['1', 'true', 'yes', 'on', 'TRUE']) {
      expect(bool({ FLAG: value }, 'FLAG', false)).toBe(true)
    }

    expect(bool({}, 'FLAG', true)).toBe(true)
    expect(bool({ FLAG: 'false' }, 'FLAG', true)).toBe(false)
  })

  test('parses ints and rejects invalid values', () => {
    expect(int({}, 'PORT', 8000)).toBe(8000)
    expect(int({ PORT: '3000' }, 'PORT', 8000)).toBe(3000)

    expect(() => int({ PORT: 'abc' }, 'PORT', 8000)).toThrow('invalid_int_env:PORT')
    expect(() => int({ PORT: '12abc' }, 'PORT', 8000)).toThrow('invalid_int_env:PORT')
  })
})
