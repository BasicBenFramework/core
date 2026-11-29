/**
 * Tests for the arg parser
 */

import { test, describe } from 'node:test'
import assert from 'node:assert'
import { parseArgs, formatOption } from './parser.js'

const PORT = { port: { type: 'string', short: 'p' } }

describe('parseArgs', () => {
  test('parses command only', () => {
    const result = parseArgs(['dev'])
    assert.strictEqual(result.command, 'dev')
    assert.deepStrictEqual(result.args, [])
    assert.deepStrictEqual(result.flags, {})
  })

  test('parses command with positional args', () => {
    const result = parseArgs(['make:controller', 'UserController'])
    assert.strictEqual(result.command, 'make:controller')
    assert.deepStrictEqual(result.args, ['UserController'])
  })

  test('parses long flags with =', () => {
    const result = parseArgs(['dev', '--port=3000'])
    assert.strictEqual(result.flags.port, '3000')
  })

  test('parses declared long flags with space', () => {
    const result = parseArgs(['dev', '--port', '3000'], PORT)
    assert.strictEqual(result.flags.port, '3000')
    assert.deepStrictEqual(result.args, [])
  })

  test('an undeclared flag never takes the next argument', () => {
    const result = parseArgs(['dev', '--port', '3000'])
    assert.strictEqual(result.flags.port, true)
    assert.deepStrictEqual(result.args, ['3000'])
  })

  test('parses boolean long flags', () => {
    const result = parseArgs(['dev', '--verbose'])
    assert.strictEqual(result.flags.verbose, true)
  })

  test('parses declared short flags with value under the long name', () => {
    const result = parseArgs(['dev', '-p', '3000'], PORT)
    assert.strictEqual(result.flags.port, '3000')
  })

  test('parses boolean short flags', () => {
    const result = parseArgs(['dev', '-x'])
    assert.strictEqual(result.flags.x, true)
  })

  test('parses combined short flags', () => {
    const result = parseArgs(['dev', '-abc'])
    assert.strictEqual(result.flags.a, true)
    assert.strictEqual(result.flags.b, true)
    assert.strictEqual(result.flags.c, true)
  })

  test('-h and -v are the global help and version flags', () => {
    assert.strictEqual(parseArgs(['-v']).flags.version, true)
    assert.strictEqual(parseArgs(['dev', '-h']).flags.help, true)
  })

  test('handles empty argv', () => {
    const result = parseArgs([])
    assert.strictEqual(result.command, null)
    assert.deepStrictEqual(result.args, [])
    assert.deepStrictEqual(result.flags, {})
  })

  test('flags before the command do not hide it', () => {
    const result = parseArgs(['--verbose', 'dev'])
    assert.strictEqual(result.flags.verbose, true)
    assert.strictEqual(result.command, 'dev')
  })

  test('declared defaults apply', () => {
    const result = parseArgs(['dev'], { port: { type: 'string', default: '3001' } })
    assert.strictEqual(result.flags.port, '3001')
  })

  test('help-only option fields are not passed to util.parseArgs', () => {
    const result = parseArgs(['dev', '--port', '1'], {
      port: { type: 'string', value: '<port>', description: 'Port' }
    })
    assert.strictEqual(result.flags.port, '1')
  })
})

describe('formatOption', () => {
  test('shows the value placeholder and short alias', () => {
    assert.strictEqual(formatOption('port', { type: 'string', value: '<port>' }), '--port <port>')
    assert.strictEqual(formatOption('watch', { type: 'boolean', short: 'w' }), '--watch, -w')
  })
})
