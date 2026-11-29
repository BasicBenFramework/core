import { test, describe } from 'node:test'
import assert from 'node:assert'
import { createCipheriv, createHash, randomBytes } from 'node:crypto'
import { seal, open, isSealed, deriveSealKey, SEAL_PREFIX } from './seal.js'
import { encryptSecret, decryptSecret } from './totp.js'

const KEY = 'test-app-key-0123456789'

describe('seal / open', () => {
  test('round-trips text, including non-ASCII', () => {
    const sealed = seal('sk_live_ünïcode ✓', KEY)
    assert.ok(sealed.startsWith(SEAL_PREFIX))
    assert.strictEqual(open(sealed, KEY), 'sk_live_ünïcode ✓')
  })

  test('the format is enc:v1:<iv>.<tag>.<ciphertext> in base64url', () => {
    const parts = seal('x', KEY).slice(SEAL_PREFIX.length).split('.')
    assert.strictEqual(parts.length, 3)
    for (const part of parts) assert.match(part, /^[A-Za-z0-9_-]+$/)
    assert.strictEqual(Buffer.from(parts[0], 'base64url').length, 12)
    assert.strictEqual(Buffer.from(parts[1], 'base64url').length, 16)
  })

  test('a fresh IV each time', () => {
    assert.notStrictEqual(seal('same', KEY), seal('same', KEY))
  })

  test('another key, another context, or an edit opens to null', () => {
    const sealed = seal('secret', KEY, { context: 'a' })
    assert.strictEqual(open(sealed, KEY, { context: 'a' }), 'secret')
    assert.strictEqual(open(sealed, 'other-key', { context: 'a' }), null)
    assert.strictEqual(open(sealed, KEY, { context: 'b' }), null)
    assert.strictEqual(open(sealed, KEY), null)

    const [iv, tag, body] = sealed.slice(SEAL_PREFIX.length).split('.')
    const flipped = Buffer.from(body, 'base64url')
    flipped[0] ^= 1
    assert.strictEqual(open(`${SEAL_PREFIX}${iv}.${tag}.${flipped.toString('base64url')}`, KEY, { context: 'a' }), null)
  })

  test('values that are not sealed open to null', () => {
    for (const value of [null, undefined, '', 'plain', 'enc:v1:', 'enc:v1:a.b', 42]) {
      assert.strictEqual(open(/** @type {any} */ (value), KEY), null)
    }
    assert.strictEqual(isSealed('enc:v1:x'), true)
    assert.strictEqual(isSealed('x'), false)
  })

  test('a missing key throws: that is configuration, not a bad value', () => {
    assert.throws(() => seal('x', ''), /requires a key/)
    assert.throws(() => open('enc:v1:a.b.c', ''), /requires a key/)
  })

  test('a Buffer key works', () => {
    const key = randomBytes(32)
    assert.strictEqual(open(seal('b', key), key), 'b')
  })

  test('opens values written in the CMS settings format, given its context', () => {
    // The CMS's secrets.ts: SHA-256("basicben-cms settings v1\0" + APP_KEY), enc:v1:, base64url.
    const raw = createHash('sha256').update(`basicben-cms settings v1\0${KEY}`).digest()
    assert.deepStrictEqual(deriveSealKey(KEY, 'basicben-cms settings v1'), raw)
    const iv = randomBytes(12)
    const cipher = createCipheriv('aes-256-gcm', raw, iv)
    const body = Buffer.concat([cipher.update('legacy', 'utf8'), cipher.final()])
    const stored = 'enc:v1:' + [iv, cipher.getAuthTag(), body].map((p) => p.toString('base64url')).join('.')
    assert.strictEqual(open(stored, KEY, { context: 'basicben-cms settings v1' }), 'legacy')
  })
})

describe('TOTP secret encryption keeps its stored format', () => {
  test('a value written by the previous implementation still decrypts', () => {
    const iv = randomBytes(12)
    const cipher = createCipheriv('aes-256-gcm', createHash('sha256').update(KEY).digest(), iv)
    const body = Buffer.concat([cipher.update('JBSWY3DPEHPK3PXP', 'utf8'), cipher.final()])
    const stored = [iv, cipher.getAuthTag(), body].map((p) => p.toString('base64')).join(':')
    assert.strictEqual(decryptSecret(stored, KEY), 'JBSWY3DPEHPK3PXP')
  })

  test('encryptSecret still writes iv:tag:ciphertext in base64', () => {
    const parts = encryptSecret('JBSWY3DPEHPK3PXP', KEY).split(':')
    assert.strictEqual(parts.length, 3)
    assert.strictEqual(Buffer.from(parts[0], 'base64').length, 12)
    assert.strictEqual(decryptSecret(parts.join(':'), KEY), 'JBSWY3DPEHPK3PXP')
  })

  test('decryptSecret without a key is null, as before', () => {
    assert.strictEqual(decryptSecret(encryptSecret('A', KEY), ''), null)
  })
})
