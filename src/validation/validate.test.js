/**
 * Tests for the core validate function
 */

import { test, describe } from 'node:test'
import assert from 'node:assert'
import { validate, rules } from './index.js'

describe('validate', () => {
  test('passes with valid data', async () => {
    const result = await validate(
      { email: 'test@example.com' },
      { email: [rules.required, rules.email] }
    )

    assert.ok(result.passes())
    assert.ok(!result.fails())
  })

  test('fails with invalid data', async () => {
    const result = await validate(
      { email: 'not-an-email' },
      { email: [rules.required, rules.email] }
    )

    assert.ok(result.fails())
    assert.ok(!result.passes())
  })

  test('returns errors object', async () => {
    const result = await validate(
      { email: '' },
      { email: [rules.required] }
    )

    assert.ok(result.errors.email)
    assert.strictEqual(result.errors.email[0], 'email is required')
  })

  test('first() returns first error', async () => {
    const result = await validate(
      { email: '' },
      { email: [rules.required, rules.email] }
    )

    assert.strictEqual(result.first('email'), 'email is required')
  })

  test('all() returns flat array', async () => {
    const result = await validate(
      { email: '', name: '' },
      {
        email: [rules.required],
        name: [rules.required]
      }
    )

    const all = result.all()
    assert.strictEqual(all.length, 2)
    assert.ok(all.some(e => e.field === 'email'))
    assert.ok(all.some(e => e.field === 'name'))
  })

  test('validates multiple fields', async () => {
    const result = await validate(
      { email: 'test@example.com', name: 'Alice', age: 25 },
      {
        email: [rules.required, rules.email],
        name: [rules.required, rules.string],
        age: [rules.required, rules.integer]
      }
    )

    assert.ok(result.passes())
  })

  test('stops on first error per field', async () => {
    const result = await validate(
      { email: '' },
      { email: [rules.required, rules.email, rules.min(5)] }
    )

    // Should only have the "required" error, not email or min
    assert.strictEqual(result.errors.email.length, 1)
    assert.strictEqual(result.first('email'), 'email is required')
  })
})

describe('validate values', () => {
  test('values holds only declared fields, as given', async () => {
    const result = await validate(
      { title: 'Hi', body: 'Text', role: 'admin', is_admin: true },
      { title: [rules.required, rules.string], body: [rules.optional, rules.string] }
    )
    assert.strictEqual(result.passes(), true)
    assert.deepStrictEqual(result.values, { title: 'Hi', body: 'Text' })
  })

  test('a failing field is left out of values', async () => {
    const result = await validate({ email: 'nope', name: 'Ben' }, {
      email: [rules.required, rules.email],
      name: [rules.required]
    })
    assert.strictEqual(result.fails(), true)
    assert.deepStrictEqual(result.values, { name: 'Ben' })
    assert.ok(result.errors.email)
  })

  test('an absent optional field is left out; null and empty string are kept', async () => {
    const result = await validate({ bio: null, site: '' }, {
      bio: [rules.optional, rules.string],
      site: [rules.optional, rules.url],
      nickname: [rules.optional, rules.string]
    })
    assert.strictEqual(result.passes(), true)
    assert.deepStrictEqual(result.values, { bio: null, site: '' })
    assert.strictEqual('nickname' in result.values, false)
  })

  test('the existing fields are unchanged', async () => {
    const result = await validate({}, { email: [rules.required] })
    assert.deepStrictEqual(Object.keys(result.errors), ['email'])
    assert.strictEqual(result.first('email'), 'email is required')
    assert.deepStrictEqual(result.values, {})
  })
})
