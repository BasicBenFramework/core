/**
 * Tests for choosing content:rerender's tables
 */

import { test, describe } from 'node:test'
import assert from 'node:assert'
import { rerenderTables, DEFAULT_TABLES } from './content-rerender.js'

describe('content:rerender tables', () => {
  test('defaults to posts and pages', () => {
    assert.deepStrictEqual(DEFAULT_TABLES, ['posts', 'pages'])
    assert.deepStrictEqual(rerenderTables([], {}), ['posts', 'pages'])
    assert.deepStrictEqual(rerenderTables(), ['posts', 'pages'])
  })

  test('content.tables in the config replaces the default', () => {
    assert.deepStrictEqual(rerenderTables([], { content: { tables: ['articles'] } }), ['articles'])
  })

  test('an empty configured list falls back to the default', () => {
    assert.deepStrictEqual(rerenderTables([], { content: { tables: [] } }), ['posts', 'pages'])
  })

  test('tables named on the command line win', () => {
    assert.deepStrictEqual(rerenderTables(['docs'], { content: { tables: ['articles'] } }), ['docs'])
  })
})
