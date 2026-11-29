/**
 * Tests for the SPA history fallback
 */

import { test, describe, before, after } from 'node:test'
import assert from 'node:assert'
import { mkdtempSync, writeFileSync, rmSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spaFallback, memorySource, fileSource } from './static.js'

const INDEX_HTML = '<!doctype html><title>shell</title>'

let tmpRoot
let originalCwd

/** Minimal res double — the fallback only needs these */
function mockRes() {
  return {
    statusCode: 200,
    headers: {},
    body: '',
    headersSent: false,
    setHeader(k, v) { this.headers[k.toLowerCase()] = v },
    getHeader(k) { return this.headers[k.toLowerCase()] },
    end(data) { if (data) this.body += data; this.ended = true },
    on() {},
    once() {},
    emit() {}
  }
}

/** Collect the streamed body, since the fallback pipes rather than ends */
function mockPipeableRes() {
  const res = mockRes()
  res.write = (chunk) => { res.body += chunk; return true }
  res.emit = () => {}
  return res
}

function run(handler, req) {
  return new Promise((resolve) => {
    const res = mockPipeableRes()
    const done = () => resolve(res)
    res.end = (data) => { if (data) res.body += data; res.ended = true; done() }
    handler(req, res)
    // piped responses finish asynchronously
    setTimeout(() => { if (!res.ended) done() }, 50)
  })
}

describe('spaFallback', () => {
  before(() => {
    originalCwd = process.cwd()
    tmpRoot = mkdtempSync(join(tmpdir(), 'basicben-spa-'))
    mkdirSync(join(tmpRoot, 'client'), { recursive: true })
    writeFileSync(join(tmpRoot, 'client', 'index.html'), INDEX_HTML)
    process.chdir(tmpRoot)
  })

  after(() => {
    process.chdir(originalCwd)
    rmSync(tmpRoot, { recursive: true, force: true })
  })

  test('serves the shell for an unmatched client route', async () => {
    let fellThrough = false
    const handler = spaFallback({ dir: 'client', spa: true }, () => { fellThrough = true })

    const res = await run(handler, { method: 'GET', path: '/docs/routing', url: '/docs/routing' })

    assert.strictEqual(fellThrough, false)
    assert.strictEqual(res.statusCode, 200)
    assert.strictEqual(res.headers['content-type'], 'text/html; charset=utf-8')
  })

  test('never caches the shell', async () => {
    const handler = spaFallback({ dir: 'client', spa: true }, () => {})
    const res = await run(handler, { method: 'GET', path: '/docs', url: '/docs' })

    assert.strictEqual(res.headers['cache-control'], 'no-cache')
  })

  test('falls through for API paths', async () => {
    let fellThrough = false
    const handler = spaFallback({ dir: 'client', spa: true }, () => { fellThrough = true })

    await run(handler, { method: 'GET', path: '/api/posts', url: '/api/posts' })

    assert.strictEqual(fellThrough, true)
  })

  test('falls through for non-GET requests', async () => {
    let fellThrough = false
    const handler = spaFallback({ dir: 'client', spa: true }, () => { fellThrough = true })

    await run(handler, { method: 'POST', path: '/docs', url: '/docs' })

    assert.strictEqual(fellThrough, true)
  })

  test('falls through for missing assets so they 404 properly', async () => {
    let fellThrough = false
    const handler = spaFallback({ dir: 'client', spa: true }, () => { fellThrough = true })

    await run(handler, { method: 'GET', path: '/assets/gone.js', url: '/assets/gone.js' })

    assert.strictEqual(fellThrough, true)
  })

  test('honours a custom exclude list', async () => {
    let fellThrough = false
    const handler = spaFallback(
      { dir: 'client', spa: true, spaExclude: [/^\/api\//, /^\/webhooks\//] },
      () => { fellThrough = true }
    )

    await run(handler, { method: 'GET', path: '/webhooks/stripe', url: '/webhooks/stripe' })

    assert.strictEqual(fellThrough, true)
  })

  test('falls through when the shell does not exist', async () => {
    let fellThrough = false
    const handler = spaFallback({ dir: 'nonexistent', spa: true }, () => { fellThrough = true })

    await run(handler, { method: 'GET', path: '/docs', url: '/docs' })

    assert.strictEqual(fellThrough, true)
  })
})

describe('serveStatic conditional requests and ranges', () => {
  const BODY = 'abcdefghijklmnopqrstuvwxyz'

  let root
  let previousCwd
  let handler

  before(async () => {
    previousCwd = process.cwd()
    root = mkdtempSync(join(tmpdir(), 'basicben-static-'))
    mkdirSync(join(root, 'public'), { recursive: true })
    writeFileSync(join(root, 'public', 'file.txt'), BODY)
    process.chdir(root)

    const { serveStatic } = await import('./static.js')
    handler = serveStatic({ dir: 'public' })
  })

  after(() => {
    process.chdir(previousCwd)
    rmSync(root, { recursive: true, force: true })
  })

  const get = (headers = {}, method = 'GET') =>
    run(handler, { method, path: '/file.txt', url: '/file.txt', headers })

  test('sends an ETag and advertises range support', async () => {
    const res = await get()

    assert.ok(res.headers.etag, 'no ETag was sent')
    assert.strictEqual(res.headers['accept-ranges'], 'bytes')
    assert.strictEqual(res.body, BODY)
  })

  test('returns 304 for a matching ETag', async () => {
    // This is what was broken: Last-Modified was sent and the conditional
    // request that came back was answered with the whole file.
    const first = await get()
    const second = await get({ 'if-none-match': first.headers.etag })

    assert.strictEqual(second.statusCode, 304)
    assert.strictEqual(second.body, '')
  })

  test('returns 304 for If-Modified-Since', async () => {
    const first = await get()
    const res = await get({ 'if-modified-since': first.headers['last-modified'] })

    assert.strictEqual(res.statusCode, 304)
    assert.strictEqual(res.body, '')
  })

  test('a stale validator still gets the body', async () => {
    const res = await get({ 'if-none-match': '"not-the-tag"' })

    assert.strictEqual(res.statusCode, 200)
    assert.strictEqual(res.body, BODY)
  })

  test('serves a byte range as 206', async () => {
    const res = await get({ range: 'bytes=0-4' })

    assert.strictEqual(res.statusCode, 206)
    assert.strictEqual(res.body, 'abcde')
    assert.strictEqual(res.headers['content-range'], `bytes 0-4/${BODY.length}`)
    assert.strictEqual(res.headers['content-length'], 5)
  })

  test('serves a suffix range', async () => {
    const res = await get({ range: 'bytes=-3' })

    assert.strictEqual(res.statusCode, 206)
    assert.strictEqual(res.body, 'xyz')
  })

  test('an unsatisfiable range is 416', async () => {
    const res = await get({ range: `bytes=${BODY.length + 10}-` })

    assert.strictEqual(res.statusCode, 416)
    assert.strictEqual(res.headers['content-range'], `bytes */${BODY.length}`)
  })

  test('a HEAD request sends headers and no body', async () => {
    const res = await get({}, 'HEAD')

    assert.strictEqual(res.body, '')
    assert.strictEqual(res.headers['content-length'], BODY.length)
  })
})

describe('serveStatic untrusted (uploads) mount', () => {
  let root
  let previousCwd
  let handler

  before(async () => {
    previousCwd = process.cwd()
    root = mkdtempSync(join(tmpdir(), 'basicben-static-untrusted-'))
    mkdirSync(join(root, 'uploads'), { recursive: true })
    writeFileSync(join(root, 'uploads', 'evil.html'), '<script>alert(1)</script>')
    writeFileSync(join(root, 'uploads', 'evil.svg'), '<svg onload="alert(1)"/>')
    writeFileSync(join(root, 'uploads', 'photo.png'), 'png-bytes')
    process.chdir(root)

    const { serveStatic } = await import('./static.js')
    handler = serveStatic({ dir: 'uploads', prefix: '/uploads', untrusted: true })
  })

  after(() => {
    process.chdir(previousCwd)
    rmSync(root, { recursive: true, force: true })
  })

  const get = (path) => run(handler, { method: 'GET', path, url: path, headers: {} })

  for (const file of ['evil.html', 'evil.svg']) {
    test(`${file} is a download, not a document`, async () => {
      const res = await get(`/uploads/${file}`)

      assert.strictEqual(res.headers['content-type'], 'application/octet-stream')
      assert.strictEqual(res.headers['content-disposition'], 'attachment')
      assert.strictEqual(res.headers['x-content-type-options'], 'nosniff')
      assert.strictEqual(res.headers['content-security-policy'], 'sandbox')
    })
  }

  test('an image is still served inline, sandboxed and unsniffable', async () => {
    const res = await get('/uploads/photo.png')

    assert.strictEqual(res.headers['content-type'], 'image/png')
    assert.strictEqual(res.headers['content-disposition'], undefined)
    assert.strictEqual(res.headers['x-content-type-options'], 'nosniff')
    assert.strictEqual(res.headers['content-security-policy'], 'sandbox')
    assert.strictEqual(res.body, 'png-bytes')
  })
})

describe('spaFallback with a source', () => {
  const SHELL = '<!doctype html><title>clean shell</title>'
  const BIG = '<!doctype html>' + '<p>prerendered</p>'.repeat(200)

  const source = memorySource({
    'index.html': '<!doctype html><title>home</title>',
    '.basicben/shell.html': SHELL,
    '.basicben/routes.json': JSON.stringify({ routes: ['/', '/docs/:page', '/posts/:slug'] }),
    '404.html': '<!doctype html><title>not found</title>',
    'docs/routing.html': BIG
  })

  test('reads the shell, pages and 404 from the source, not the disk', async () => {
    const handler = spaFallback({ dir: 'nowhere-on-disk', spa: true, spaSource: source }, () => {})

    const shell = await run(handler, { method: 'GET', path: '/posts/hello', url: '/posts/hello', headers: {} })
    assert.strictEqual(shell.statusCode, 200)
    assert.strictEqual(shell.body, SHELL)
    assert.strictEqual(shell.headers['content-length'], Buffer.byteLength(SHELL))

    const page = await run(handler, { method: 'GET', path: '/docs/routing', url: '/docs/routing', headers: {} })
    assert.strictEqual(page.body, BIG)

    const missing = await run(handler, { method: 'GET', path: '/nope/at/all', url: '/nope/at/all', headers: {} })
    assert.strictEqual(missing.statusCode, 404)
    assert.match(missing.body, /not found/)
  })

  test('compresses in memory, and HEAD sends the length without the body', async () => {
    const { gunzipSync } = await import('node:zlib')
    const handler = spaFallback({ dir: 'x', spa: true, spaSource: source }, () => {})
    const req = { method: 'GET', path: '/docs/routing', url: '/docs/routing', headers: { 'accept-encoding': 'gzip' } }

    let sent
    const res = mockRes()
    res.end = (data) => { sent = data }
    await handler(req, res)
    assert.strictEqual(res.headers['content-encoding'], 'gzip')
    assert.strictEqual(res.headers['content-length'], sent.length)
    assert.strictEqual(gunzipSync(sent).toString(), BIG)

    const head = mockRes()
    let headBody = 'unset'
    head.end = (data) => { headBody = data }
    await handler({ ...req, method: 'HEAD' }, head)
    assert.strictEqual(headBody, undefined)
    assert.strictEqual(head.headers['content-length'], sent.length)
  })

  test('falls through when the source has no shell', async () => {
    let fellThrough = false
    const handler = spaFallback({ spa: true, spaSource: memorySource({}) }, () => { fellThrough = true })
    await handler({ method: 'GET', path: '/docs', url: '/docs', headers: {} }, mockRes())
    assert.strictEqual(fellThrough, true)
  })

  test('accepts an async source with byte contents, as an assets binding gives', async () => {
    const asyncSource = { read: async (path) => (path === 'index.html' ? new TextEncoder().encode(SHELL) : null) }
    const handler = spaFallback({ spa: true, spaSource: asyncSource }, () => {})
    const res = await run(handler, { method: 'GET', path: '/x', url: '/x', headers: {} })
    assert.strictEqual(res.body, SHELL)
  })
})

describe('fileSource', () => {
  test('reads below its root and nothing outside it', async () => {
    const root = mkdtempSync(join(tmpdir(), 'basicben-source-'))
    try {
      mkdirSync(join(root, 'client'))
      writeFileSync(join(root, 'client', 'index.html'), INDEX_HTML)
      writeFileSync(join(root, 'secret.txt'), 'outside')
      const source = fileSource(join(root, 'client'))

      assert.strictEqual(String(await source.read('index.html')), INDEX_HTML)
      assert.strictEqual(await source.read('../secret.txt'), null)
      assert.strictEqual(await source.read('missing.html'), null)
      assert.strictEqual(await source.read(''), null, 'the directory itself is not a file')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})

describe('createServer with static.serve false', () => {
  let root
  let cwd
  before(() => {
    cwd = process.cwd()
    root = mkdtempSync(join(tmpdir(), 'basicben-serve-'))
    mkdirSync(join(root, 'client'))
    process.chdir(root)
  })
  after(() => {
    process.chdir(cwd)
    rmSync(root, { recursive: true, force: true })
  })

  test('keeps the SPA fallback from a source and serves no files', async () => {
    const { createServer } = await import('./index.js')
    const app = await createServer({
      autoloadRoutes: false, autoloadMiddleware: false, cors: false, storage: { driver: false },
      static: { serve: false, dir: 'client', spa: true, spaSource: memorySource({ 'index.html': INDEX_HTML }) }
    })
    // On disk, where serveStatic would find it if it were mounted.
    writeFileSync(join(root, 'client', 'robots.txt'), 'User-agent: *')
    app.get('/api/ping', (req, res) => res.json({ pong: true }))

    const call = async (url) => {
      const res = mockRes()
      res.removeHeader = (k) => { delete res.headers[k.toLowerCase()] }
      res.end = function (data) { if (data) this.body += data; this.headersSent = true; this.writableEnded = true; return this }
      await app.handle({ method: 'GET', url, headers: { host: 'x.test' }, on() {}, socket: {} }, res)
      // The request.after hook wraps res.end and writes after it settles.
      await new Promise((resolve) => setImmediate(resolve))
      return res
    }

    assert.strictEqual((await call('/admin/posts')).body, INDEX_HTML)
    assert.deepStrictEqual(JSON.parse((await call('/api/ping')).body), { pong: true })
    assert.strictEqual((await call('/robots.txt')).statusCode, 404, 'files are left to the platform')
  })
})
