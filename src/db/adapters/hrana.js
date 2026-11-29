/**
 * The Hrana 3 value codec used by the Turso adapter.
 *
 * Hrana tags every value with its type, and **integers travel as strings**:
 * JSON numbers are doubles, and a 64-bit rowid does not survive one. Encoding
 * binds JS values; decoding turns result rows back into plain objects.
 */

import { normalizeParams } from './params.js'

/**
 * Build a Hrana statement.
 */
export function buildStmt(sql, params, wantRows) {
  return {
    sql,
    args: normalizeParams(params).map(encodeValue),
    want_rows: Boolean(wantRows)
  }
}

/**
 * JS value → Hrana Value.
 *
 * @param {*} value
 * @returns {Object}
 */
export function encodeValue(value) {
  if (value === null || value === undefined) {
    return { type: 'null' }
  }

  // SQLite has no boolean type and libSQL rejects one, so match the SQLite
  // adapter and store 1/0.
  if (typeof value === 'boolean') {
    return { type: 'integer', value: value ? '1' : '0' }
  }

  if (typeof value === 'bigint') {
    return { type: 'integer', value: value.toString() }
  }

  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new Error(`Cannot bind non-finite number ${value}`)
    }
    return Number.isInteger(value)
      ? { type: 'integer', value: String(value) }
      : { type: 'float', value }
  }

  if (typeof value === 'string') {
    return { type: 'text', value }
  }

  if (value instanceof Uint8Array || Buffer.isBuffer(value)) {
    return { type: 'blob', base64: Buffer.from(value).toString('base64') }
  }

  if (value instanceof Date) {
    return { type: 'text', value: value.toISOString() }
  }

  throw new Error(`Cannot bind value of type ${typeof value} to a Turso parameter`)
}

/**
 * Hrana Value → JS value.
 *
 * @param {Object} value
 * @returns {*}
 */
export function decodeValue(value) {
  if (!value || typeof value !== 'object') return null

  switch (value.type) {
    case 'null':
      return null
    case 'integer':
      return toNumber(value.value)
    case 'float':
      return typeof value.value === 'number' ? value.value : Number(value.value)
    case 'text':
      return value.value
    case 'blob':
      return Buffer.from(value.base64 ?? '', 'base64')
    default:
      return null
  }
}

/**
 * Integers arrive as strings. Return a number when one is exact, and a BigInt
 * when it is not — silently rounding a rowid past 2^53 would be worse than
 * handing back a type the caller has to notice.
 *
 * @param {string|number} raw
 * @returns {number|bigint}
 */
export function toNumber(raw) {
  const n = Number(raw)
  if (Number.isSafeInteger(n)) return n

  try {
    return BigInt(raw)
  } catch {
    return n
  }
}

/**
 * StmtResult → array of row objects keyed by column name.
 */
export function decodeRows(result) {
  if (!result || !Array.isArray(result.rows)) return []

  const names = (result.cols || []).map((c, i) => c?.name ?? `column${i}`)

  return result.rows.map((row) => {
    const out = {}
    for (let i = 0; i < row.length; i++) {
      out[names[i] ?? `column${i}`] = decodeValue(row[i])
    }
    return out
  })
}
