/**
 * Sealing: authenticated encryption for secrets an app stores at rest.
 *
 * AES-256-GCM. A sealed value is a string:
 *
 *   enc:v1:<iv>.<tag>.<ciphertext>      (each part base64url)
 *
 * GCM authenticates as well as encrypts, so a value edited in the database, or
 * sealed under another key, fails to open rather than opening to garbage.
 *
 * The key is any string (usually APP_KEY) or Buffer. It is hashed with SHA-256
 * to the 32 bytes AES-256 wants. Pass a `context` label to derive a key used
 * for one purpose only, so the same APP_KEY never encrypts two kinds of data
 * under the same bytes: the derived key is SHA-256(`${context}\0${key}`).
 *
 * Changing the key makes every sealed value unreadable: `open` returns null.
 * Treat a key rotation as a migration.
 */

import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'

/** The prefix every sealed value starts with. */
export const SEAL_PREFIX = 'enc:v1:'

/**
 * @typedef {object} SealOptions
 * @property {string} [context] - a purpose label mixed into the key, e.g.
 *   `'settings v1'`. The same context must be given to `open`.
 */

/**
 * Encrypt a string for storage.
 *
 * @param {string} plaintext
 * @param {string | Buffer} [key] - defaults to APP_KEY
 * @param {SealOptions} [options]
 * @returns {string} `enc:v1:<iv>.<tag>.<ciphertext>`
 */
export function seal(plaintext, key = process.env.APP_KEY, options = {}) {
  const { iv, tag, ciphertext } = encryptGcm(Buffer.from(String(plaintext), 'utf8'), deriveSealKey(key, options.context))
  return SEAL_PREFIX + [iv, tag, ciphertext].map((part) => part.toString('base64url')).join('.')
}

/**
 * Decrypt a value made by `seal`.
 *
 * Returns null rather than throwing when the value cannot be read: not sealed,
 * edited, or sealed under another key or context. Those look the same, and the
 * caller's response is the same either way. A missing key still throws, since
 * that is a configuration error rather than a bad value.
 *
 * @param {string | null | undefined} sealed
 * @param {string | Buffer} [key] - defaults to APP_KEY
 * @param {SealOptions} [options]
 * @returns {string | null}
 */
export function open(sealed, key = process.env.APP_KEY, options = {}) {
  const derived = deriveSealKey(key, options.context)
  if (!isSealed(sealed)) return null

  const parts = sealed.slice(SEAL_PREFIX.length).split('.')
  if (parts.length !== 3) return null

  const [iv, tag, ciphertext] = parts.map((part) => Buffer.from(part, 'base64url'))
  const plain = decryptGcm({ iv, tag, ciphertext }, derived)
  return plain === null ? null : plain.toString('utf8')
}

/**
 * Whether a value looks sealed. It says nothing about whether it opens.
 *
 * @param {unknown} value
 * @returns {value is string}
 */
export function isSealed(value) {
  return typeof value === 'string' && value.startsWith(SEAL_PREFIX)
}

/**
 * The 32-byte AES key for a key and optional context.
 *
 * @param {string | Buffer | undefined} key
 * @param {string} [context]
 * @returns {Buffer}
 */
export function deriveSealKey(key, context) {
  if (key === undefined || key === null || key === '' || (Buffer.isBuffer(key) && key.length === 0)) {
    throw new Error('Sealing a value requires a key (APP_KEY)')
  }
  const hash = createHash('sha256')
  if (context) hash.update(`${context}\0`)
  return hash.update(Buffer.isBuffer(key) ? key : String(key)).digest()
}

/**
 * AES-256-GCM with a fresh 12-byte IV. The building block under `seal`, for a
 * module that keeps its own stored encoding (TOTP secrets do).
 *
 * @param {Buffer} plaintext
 * @param {Buffer} key - 32 bytes
 * @returns {{ iv: Buffer, tag: Buffer, ciphertext: Buffer }}
 */
export function encryptGcm(plaintext, key) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()])
  return { iv, tag: cipher.getAuthTag(), ciphertext }
}

/**
 * The inverse of `encryptGcm`; null when the value does not authenticate.
 *
 * @param {{ iv: Buffer, tag: Buffer, ciphertext: Buffer }} parts
 * @param {Buffer} key - 32 bytes
 * @returns {Buffer | null}
 */
export function decryptGcm({ iv, tag, ciphertext }, key) {
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, iv)
    decipher.setAuthTag(tag)
    return Buffer.concat([decipher.update(ciphertext), decipher.final()])
  } catch {
    return null
  }
}
