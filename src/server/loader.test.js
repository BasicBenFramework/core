/**
 * loadConfig: no file means defaults, and a file that fails to load is an
 * error, not a silent `{}`.
 */

import { test, describe, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadConfig, setConfig } from './loader.js'

let dir
let cwd

beforeEach(() => {
  cwd = process.cwd()
  dir = mkdtempSync(join(tmpdir(), 'basicben-config-'))
  process.chdir(dir)
})

afterEach(() => {
  process.chdir(cwd)
  rmSync(dir, { recursive: true, force: true })
})

describe('loadConfig', () => {
  test('no config file gives the defaults', async () => {
    assert.deepStrictEqual(await loadConfig(), {})
  })

  test('returns the default export', async () => {
    writeFileSync(join(dir, 'basicben.config.js'), 'export default { port: 4321 }')
    assert.deepStrictEqual(await loadConfig(), { port: 4321 })
  })

  test('reads basicben.config.mjs too', async () => {
    writeFileSync(join(dir, 'basicben.config.mjs'), 'export default { port: 4322 }')
    assert.deepStrictEqual(await loadConfig(), { port: 4322 })
  })

  test('awaits a default export that is a promise', async () => {
    writeFileSync(join(dir, 'basicben.config.js'), 'export default Promise.resolve({ port: 4323 })')
    assert.deepStrictEqual(await loadConfig(), { port: 4323 })
  })

  test('a syntax error is thrown, naming the file', async () => {
    writeFileSync(join(dir, 'basicben.config.js'), 'export default { cors: { origin: [ }')
    await assert.rejects(loadConfig(), /Could not load basicben\.config\.js/)
  })

  test('an import the config cannot resolve is thrown, not replaced by defaults', async () => {
    writeFileSync(join(dir, 'basicben.config.js'), "import { defineSite } from '@nobody/missing'\nexport default defineSite({})")
    await assert.rejects(loadConfig(), (err) => {
      assert.match(err.message, /Could not load basicben\.config\.js/)
      assert.match(err.message, /@nobody\/missing/)
      return true
    })
  })

  test('a config that throws while loading is thrown', async () => {
    writeFileSync(join(dir, 'basicben.config.js'), "throw new Error('S3_BUCKET is required')")
    await assert.rejects(loadConfig(), /S3_BUCKET is required/)
  })
})

describe('setConfig', () => {
  afterEach(() => setConfig(undefined))

  test('is what loadConfig returns, instead of the file', async () => {
    writeFileSync(join(dir, 'basicben.config.js'), 'export default { port: 1 }')
    setConfig({ port: 2 })
    assert.deepStrictEqual(await loadConfig(), { port: 2 })
  })

  test('takes a promise', async () => {
    setConfig(Promise.resolve({ port: 3 }))
    assert.deepStrictEqual(await loadConfig(), { port: 3 })
  })

  test('works with no file at all, which is the case in a bundle', async () => {
    setConfig({ db: { driver: 'turso' } })
    assert.deepStrictEqual(await loadConfig(), { db: { driver: 'turso' } })
  })

  test('undefined goes back to the file', async () => {
    writeFileSync(join(dir, 'basicben.config.js'), 'export default { port: 4 }')
    setConfig({ port: 5 })
    setConfig(undefined)
    assert.deepStrictEqual(await loadConfig(), { port: 4 })
  })

  test('createServer({ config }) installs it for every reader', async () => {
    const { createServer } = await import('./index.js')
    const app = await createServer({
      config: { trailingSlash: 'redirect', mail: { from: 'given@example.test' } },
      autoloadRoutes: false, autoloadMiddleware: false, static: false,
      storage: { driver: false }, cors: false
    })

    assert.strictEqual((await loadConfig()).mail.from, 'given@example.test', 'mail, db and storage read the same config')
    assert.strictEqual(app.hasServer, false)

    // The config reached the server too: trailingSlash is on.
    const res = await serve(app, { method: 'GET', url: '/about/' })
    assert.strictEqual(res.statusCode, 301)
    assert.strictEqual(res.headers.location, '/about')
  })

  test('createServer options override the given config', async () => {
    const { createServer } = await import('./index.js')
    const app = await createServer({
      config: { trailingSlash: 'redirect' },
      trailingSlash: false,
      autoloadRoutes: false, autoloadMiddleware: false, static: false,
      storage: { driver: false }, cors: false
    })

    const res = await serve(app, { method: 'GET', url: '/about/' })
    assert.strictEqual(res.statusCode, 404)
  })
})

/** Serve one request through app.handle with a minimal req/res pair. */
async function serve(app, { method, url, headers = {} }) {
  const { EventEmitter } = await import('node:events')
  const req = Object.assign(new EventEmitter(), { method, url, headers: { host: 'x.test', ...headers }, socket: {} })
  const res = {
    statusCode: 200,
    headers: {},
    headersSent: false,
    writableEnded: false,
    body: '',
    setHeader(k, v) { this.headers[k.toLowerCase()] = v },
    getHeader(k) { return this.headers[k.toLowerCase()] },
    removeHeader(k) { delete this.headers[k.toLowerCase()] },
    write(chunk) { this.body += chunk; return true },
    end(chunk) { if (chunk) this.body += chunk; this.headersSent = true; this.writableEnded = true },
    on() {}, once() {}, emit() {}
  }
  await app.handle(req, res)
  return res
}
