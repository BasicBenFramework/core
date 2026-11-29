import { test } from 'node:test'
import assert from 'node:assert'
import { normalizeParams } from './params.js'

test('normalizeParams accepts an array, a single value, or nothing', () => {
  assert.deepStrictEqual(normalizeParams([1, 'a']), [1, 'a'])
  assert.deepStrictEqual(normalizeParams('a'), ['a'])
  assert.deepStrictEqual(normalizeParams(0), [0])
  assert.deepStrictEqual(normalizeParams(undefined), [])
  assert.deepStrictEqual(normalizeParams(null), [])
})

test('normalizeParams applies the coerce function to every value', () => {
  const coerce = (v) => (typeof v === 'boolean' ? Number(v) : v)
  assert.deepStrictEqual(normalizeParams([true, false, 'x'], coerce), [1, 0, 'x'])
  assert.deepStrictEqual(normalizeParams(true, coerce), [1])
  assert.deepStrictEqual(normalizeParams(null, coerce), [])
})
