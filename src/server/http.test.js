/**
 * The HTTP app's request matching, served for real.
 */

import { test, describe, before, after } from 'node:test'
import assert from 'node:assert'
import { request } from 'node:http'
import { createApp } from './http.js'
import { Router } from './router.js'
import { hooks, HOOKS } from '../hooks/index.js'

function send(res, body, status = 200) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json')
  res.end(JSON.stringify(body))
}

/** A raw request, so a HEAD response's bytes can be counted. */
function raw(port, method, path) {
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, method, path }, (res) => {
      const chunks = []
      res.on('data', (c) => chunks.push(c))
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString() }))
    })
    req.on('error', reject)
    req.end()
  })
}

describe('createApp routing', () => {
  let app
  let port
  const seen = []

  before(async () => {
    app = createApp()
    app.get('/feed.xml', (req, res) => send(res, { route: 'feed' }))
    app.get('/tags/:tag', (req, res) => send(res, { tag: req.params.tag }))
    app.get('/search', (req, res) => send(res, { query: req.query }))
    app.get('/about', (req, res) => { seen.push(req.method); send(res, { route: 'about' }) })
    app.get('/streamed', (req, res) => { res.write('a'); res.end('b') })
    app.head('/own-head', (req, res) => { res.setHeader('X-Head', 'own'); res.end() })
    app.get('/own-head', (req, res) => send(res, { route: 'get' }))

    // Through the Router, as loaded route files register.
    const router = new Router()
    router.get('/posts/:slug/', (req, res) => send(res, { slug: req.params.slug }))
    router.applyTo(app)

    await new Promise((resolve) => app.listen(0, resolve))
    port = app.server.address().port
  })

  after(() => new Promise((resolve) => app.close(resolve)))

  test('a trailing slash on the request matches', async () => {
    const res = await raw(port, 'GET', '/about/')
    assert.strictEqual(res.status, 200)
    assert.deepStrictEqual(JSON.parse(res.body), { route: 'about' })
  })

  test('a trailing slash on the registered route matches too', async () => {
    const res = await raw(port, 'GET', '/posts/hello')
    assert.deepStrictEqual(JSON.parse(res.body), { slug: 'hello' })
  })

  test('the . in /feed.xml is literal', async () => {
    assert.strictEqual((await raw(port, 'GET', '/feed.xml')).status, 200)
    assert.strictEqual((await raw(port, 'GET', '/feedXxml')).status, 404)
  })

  test('an encoded slash cannot turn a param into a path', async () => {
    const res = await raw(port, 'GET', '/tags/..%2F..%2Fetc%2Fpasswd')
    assert.deepStrictEqual(JSON.parse(res.body), { tag: '..%2F..%2Fetc%2Fpasswd' })
  })

  test('params arrive decoded', async () => {
    const res = await raw(port, 'GET', '/tags/caf%C3%A9%20au%20lait')
    assert.deepStrictEqual(JSON.parse(res.body), { tag: 'café au lait' })
  })

  test('a malformed escape in a param is a plain 400, not a logged server error', async (t) => {
    const logged = t.mock.method(console, 'error', () => {})
    const env = process.env.NODE_ENV
    process.env.NODE_ENV = 'production'
    try {
      const res = await raw(port, 'GET', '/tags/%E0%A4%A')
      assert.strictEqual(res.status, 400)
      assert.deepStrictEqual(JSON.parse(res.body), { error: 'Bad Request' })
      assert.strictEqual(logged.mock.callCount(), 0)
    } finally {
      process.env.NODE_ENV = env
    }
  })

  test('repeated query keys are kept', async () => {
    const res = await raw(port, 'GET', '/search?tag=a&tag=b&q=x')
    assert.deepStrictEqual(JSON.parse(res.body), { query: { tag: ['a', 'b'], q: 'x' } })
  })

  test('HEAD runs the GET route and sends headers without a body', async () => {
    seen.length = 0
    const res = await raw(port, 'HEAD', '/about')
    assert.strictEqual(res.status, 200)
    assert.strictEqual(res.headers['content-type'], 'application/json')
    assert.strictEqual(res.body, '')
    assert.deepStrictEqual(seen, ['HEAD'])

    // The length GET would send.
    const get = await raw(port, 'GET', '/about')
    assert.strictEqual(res.headers['content-length'], String(Buffer.byteLength(get.body)))
    assert.strictEqual(res.headers['content-length'], get.headers['content-length'])
  })

  test('HEAD keeps a multi-byte body\'s byte length, and leaves a streamed body chunked', async () => {
    const res = await raw(port, 'HEAD', '/tags/caf%C3%A9')
    const get = await raw(port, 'GET', '/tags/caf%C3%A9')
    assert.strictEqual(res.headers['content-length'], get.headers['content-length'])

    const streamed = await raw(port, 'HEAD', '/streamed')
    assert.strictEqual(streamed.headers['content-length'], undefined)
  })

  test('a HEAD route of its own wins over the GET fallback', async () => {
    const res = await raw(port, 'HEAD', '/own-head')
    assert.strictEqual(res.headers['x-head'], 'own')
  })

  test('HEAD on a path with no GET route is still a 404', async () => {
    assert.strictEqual((await raw(port, 'HEAD', '/nowhere')).status, 404)
  })

  test('other methods do not fall back to GET', async () => {
    assert.strictEqual((await raw(port, 'POST', '/about')).status, 404)
  })
})

describe('Router.match and Router.route', () => {
  test('match uses the same rules, HEAD fallback included', () => {
    const router = new Router()
    router.get('/feed.xml', () => {})
    router.get('/tags/:tag', 'tags.show', () => {})
    assert.ok(router.match('GET', '/feed.xml/'))
    assert.strictEqual(router.match('GET', '/feedXxml'), null)
    assert.deepStrictEqual(router.match('HEAD', '/tags/a%20b').params, { tag: 'a b' })
  })

  test('route() encodes values so they round-trip', () => {
    const router = new Router()
    router.get('/tags/:tag', 'tags.show', () => {})
    const url = router.route('tags.show', { tag: 'a b&c?' })
    assert.strictEqual(url, '/tags/a%20b%26c%3F')
    assert.deepStrictEqual(router.match('GET', url).params, { tag: 'a b&c?' })

    // A slash is encoded so the URL still matches; it comes back encoded,
    // because a param never carries a separator.
    const slashed = router.route('tags.show', { tag: 'a/b' })
    assert.strictEqual(slashed, '/tags/a%2Fb')
    assert.deepStrictEqual(router.match('GET', slashed).params, { tag: 'a%2Fb' })
  })
})

describe('one default error and 404 path', () => {
  const quiet = (t) => {
    const error = console.error
    console.error = () => {}
    t.after(() => { console.error = error })
  }

  async function hit(app, path) {
    await new Promise((resolve) => app.server.listen(0, resolve))
    try {
      const res = await fetch(`http://127.0.0.1:${app.server.address().port}${path}`)
      return { status: res.status, body: await res.json().catch(() => null) }
    } finally {
      await new Promise((resolve) => app.server.close(resolve))
    }
  }

  function listenForErrors(t) {
    const seen = []
    const listener = ({ err, req }) => { seen.push(`${req.url} ${err.message}`) }
    hooks.on(HOOKS.REQUEST_ERROR, listener)
    t.after(() => hooks.off(HOOKS.REQUEST_ERROR, listener))
    return seen
  }

  test('createApp fires request.error once and answers with the error status', async (t) => {
    quiet(t)
    const seen = listenForErrors(t)
    const app = createApp()
    app.get('/boom', () => { throw Object.assign(new Error('teapot'), { statusCode: 418 }) })

    const res = await hit(app, '/boom')
    assert.strictEqual(res.status, 418)
    assert.deepStrictEqual(res.body, { error: 'teapot' })
    assert.deepStrictEqual(seen, ['/boom teapot'])
  })

  test('a custom onError still gets the hook', async (t) => {
    quiet(t)
    const seen = listenForErrors(t)
    const app = createApp({ onError: (err, req, res) => { res.statusCode = 503; res.end('{}') } })
    app.get('/boom', async () => { throw new Error('down') })

    assert.strictEqual((await hit(app, '/boom')).status, 503)
    assert.deepStrictEqual(seen, ['/boom down'])
  })

  test('createServer uses the same path: hook fired, JSON error, JSON 404', async (t) => {
    quiet(t)
    const seen = listenForErrors(t)
    const { createServer } = await import('./index.js')
    const app = await createServer({
      autoloadRoutes: false, autoloadMiddleware: false, static: false,
      storage: { driver: false }, cors: false
    })
    app.get('/boom', () => { throw new Error('server boom') })

    const res = await hit(app, '/boom')
    assert.strictEqual(res.status, 500)
    assert.deepStrictEqual(res.body, { error: 'server boom' })
    assert.deepStrictEqual(seen, ['/boom server boom'])

    const missing = await hit(app, '/nowhere')
    assert.strictEqual(missing.status, 404)
    assert.deepStrictEqual(missing.body, { error: 'Not Found' })
  })

  test('a route added to app.router after createServer goes live', async () => {
    const { createServer } = await import('./index.js')
    const app = await createServer({
      autoloadRoutes: false, autoloadMiddleware: false, static: false,
      storage: { driver: false }, cors: false
    })
    app.router.get('/late', (req, res) => res.json({ late: true }))

    const res = await hit(app, '/late')
    assert.strictEqual(res.status, 200)
    assert.deepStrictEqual(res.body, { late: true })
  })
})

describe('createApp without a server', () => {
  test('builds no http.Server until one is asked for', () => {
    const app = createApp()
    assert.strictEqual(app.hasServer, false)
    app.server
    assert.strictEqual(app.hasServer, true)
  })

  test('app.handle serves a request with no server at all', async () => {
    const app = createApp()
    app.get('/hello/:name', (req, res) => send(res, { hello: req.params.name, q: req.query.x }))

    let ended
    const res = {
      statusCode: 200,
      headers: {},
      headersSent: false,
      setHeader(k, v) { this.headers[k.toLowerCase()] = v },
      getHeader(k) { return this.headers[k.toLowerCase()] },
      end(body) { ended = body; this.headersSent = true }
    }
    await app.handle({ method: 'GET', url: '/hello/ben?x=1', headers: { host: 'x.test' } }, res)

    assert.strictEqual(app.hasServer, false)
    assert.deepStrictEqual(JSON.parse(ended), { hello: 'ben', q: '1' })
  })

  test('app.handle never rejects, even when the error handler throws', async () => {
    const app = createApp({ onError: () => { throw new Error('handler broke') } })
    app.get('/boom', () => { throw new Error('boom') })

    const error = console.error
    console.error = () => {}
    try {
      const res = {
        statusCode: 200, headers: {}, headersSent: false,
        setHeader(k, v) { this.headers[k.toLowerCase()] = v },
        getHeader(k) { return this.headers[k.toLowerCase()] },
        end() { this.headersSent = true }
      }
      await app.handle({ method: 'GET', url: '/boom', headers: {} }, res)
      assert.strictEqual(res.statusCode, 500)
    } finally {
      console.error = error
    }
  })

  test('app.server.emit("request") still dispatches, as a serverless entry does', async () => {
    const app = createApp()
    app.get('/emitted', (req, res) => send(res, { ok: true }))

    const listener = createApp()
    listener.use((req, res) => app.server.emit('request', req, res))
    await new Promise((resolve) => listener.listen(0, resolve))
    try {
      const res = await raw(listener.server.address().port, 'GET', '/emitted')
      assert.deepStrictEqual(JSON.parse(res.body), { ok: true })
      assert.strictEqual(app.server.listening, false, 'the emitting app never listened')
    } finally {
      await new Promise((resolve) => listener.close(resolve))
    }
  })

  test('close() with no server calls back and creates none', async () => {
    const app = createApp()
    await new Promise((resolve) => app.close(resolve))
    assert.strictEqual(app.hasServer, false)
  })
})
