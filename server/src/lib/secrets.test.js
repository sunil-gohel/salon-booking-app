import { expect, it } from 'vitest'
import { secretMatches } from './secrets.js'

it('only the right secret matches, and a secret that is not set matches nothing', () => {
  expect(secretMatches('abc', 'abc')).toBe(true)
  for (const [given, expected] of [['abd', 'abc'], ['ab', 'abc'], ['', 'abc'], [undefined, 'abc'], ['', ''], ['undefined', undefined], ['', undefined]]) {
    expect([given, expected, secretMatches(given, expected)]).toEqual([given, expected, false])
  }
})
