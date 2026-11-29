/**
 * The middleware createServer puts in front of every app, in order.
 *
 * Split out of ./index.js so the order — which matters, and is explained
 * step by step below — reads in one place.
 */

import { bodyParser } from './body-parser.js'
import { cors } from './cors.js'
import { serveStatic } from './static.js'
import { loadMiddleware } from './loader.js'
import { securityHeaders } from './security-headers.js'
import { hooks, HOOKS } from '../hooks/index.js'
import { markEnding, isEnding } from './response-state.js'

/**
 * Install createServer's middleware stack on `app`, then the app's own
 * middleware from `config.middlewareDir`.
 *
 * @param {ReturnType<typeof import('./http.js').createApp>} app
 * @param {Record<string, any>} mergedConfig - createServer's merged config
 */
export async function useCoreMiddleware(app, mergedConfig) {
  // Core middleware
  app.use(addResponseHelpers)

  // `/about` and `/about/` both match the same route, which a search engine
  // sees as two pages with the same content. `trailingSlash: 'redirect'`
  // answers the slashed form of a GET or HEAD with a 301 to the bare one.
  if (mergedConfig.trailingSlash === 'redirect') {
    app.use(redirectTrailingSlash)
  }

  // First, so every response — 404s and errors included — carries them, and
  // before any handler, so one that sets its own header replaces the default.
  if (mergedConfig.securityHeaders !== false) {
    app.use(securityHeaders(mergedConfig.securityHeaders === true ? {} : (mergedConfig.securityHeaders || {})))
  }

  // Request hooks middleware
  app.use(requestHooksMiddleware)

  if (mergedConfig.cors) {
    app.use(cors(mergedConfig.cors === true ? {} : mergedConfig.cors))
  }

  // Presigned uploads on the local driver land here, and this has to run
  // *before* the body parser: the parser drains every non-GET request into a
  // utf8 string, which both consumes the stream and corrupts binary. That is
  // the reason the previous multipart upload path could never have worked.
  const storageConfig = mergedConfig.storage || {}
  if (storageConfig.driver !== false && !storageConfig.bucket && !process.env.S3_BUCKET) {
    const { localUploadReceiver } = await import('../storage/local-upload.js')
    app.use(localUploadReceiver({
      dir: storageConfig.dir,
      baseUrl: storageConfig.baseUrl,
      secret: storageConfig.secret,
      maxSize: storageConfig.maxSize
    }))

    // And the files it accepts have to be readable again.
    //
    // In development the app's static root is `public`, so `/uploads/...`
    // resolved by accident. A production build serves `dist/client`, which is
    // written at build time — so every file uploaded after the build 404'd,
    // in the admin media library and on the content API alike. Mounted ahead
    // of the app's own static middleware so the upload directory answers for
    // its own prefix rather than depending on where the app happens to serve
    // from.
    //
    // Marked untrusted: users write to this directory, so nothing in it may
    // render as a document or run as script on the app's origin.
    app.use(serveStatic({
      dir: storageConfig.dir || 'public/uploads',
      prefix: storageConfig.baseUrl || '/uploads',
      untrusted: true
    }))
  }

  if (mergedConfig.bodyParser !== false) {
    app.use(bodyParser(mergedConfig.bodyParser || {}))
  }

  // `serve: false` keeps the SPA fallback (createServer's onNoMatch) and drops
  // the file serving, for a platform that serves the static files itself
  // before the app sees the request: Workers' assets, a CDN.
  if (mergedConfig.static && mergedConfig.static.serve !== false) {
    app.use(serveStatic(mergedConfig.static === true ? {} : mergedConfig.static))
  }

  // Load user middleware
  if (mergedConfig.autoloadMiddleware !== false) {
    const userMiddleware = await loadMiddleware(mergedConfig.middlewareDir)
    for (const mw of userMiddleware) {
      app.use(mw)
    }
  }
}

/**
 * 301 from `/path/` to `/path`, keeping the query string. GET and HEAD only:
 * a redirected POST would lose its body in some clients. `/` is left alone,
 * and so is `//`, which is not a path to redirect but an open-redirect probe.
 */
export function redirectTrailingSlash(req, res, next) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next()
  const path = req.path || '/'
  if (path.length <= 1 || !path.endsWith('/') || path.startsWith('//')) return next()

  const bare = path.replace(/\/+$/, '') || '/'
  const query = (req.url || '').includes('?') ? req.url.slice(req.url.indexOf('?')) : ''
  res.statusCode = 301
  res.setHeader('Location', bare + query)
  res.setHeader('Content-Length', 0)
  res.end()
}

/**
 * Request hooks middleware - fires request.before and request.after hooks
 */
async function requestHooksMiddleware(req, res, next) {
  // Store original end method
  const originalEnd = res.end.bind(res)
  let responseData = null

  // Fire request.before hook
  try {
    const context = await hooks.filter(HOOKS.REQUEST_BEFORE, { req, res })
    // Allow hooks to modify req/res or short-circuit
    if (context.handled) {
      return
    }
  } catch (err) {
    console.error('Error in request.before hook:', err.message)
  }

  // Override res.end to capture response and fire request.after
  res.end = async function(data, encoding) {
    // The first end() wins. A second one — typically an error handler running
    // after a handler already answered — would be a write after end.
    if (isEnding(res)) return res
    markEnding(res)

    responseData = data

    // Fire request.after hook
    try {
      await hooks.fire(HOOKS.REQUEST_AFTER, {
        req,
        res,
        responseData,
        statusCode: res.statusCode
      })
    } catch (err) {
      console.error('Error in request.after hook:', err.message)
    }

    // Call original end
    originalEnd(data, encoding)
  }

  next()
}

/**
 * Response helpers - added to res object
 */
export function addResponseHelpers(req, res, next) {
  /**
   * Send JSON response
   */
  // An explicit second argument wins; otherwise whatever res.status() already
  // set is kept. Defaulting to 200 here made `res.status(404).json(...)` — the
  // idiom everyone reaches for — silently answer 200.
  res.json = (data, statusCode) => {
    if (statusCode !== undefined) {
      res.statusCode = statusCode
    }
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify(data))
  }

  /**
   * Send response with status code
   */
  res.status = (code) => {
    res.statusCode = code
    return res
  }

  /**
   * Send text response
   *
   * Without a Content-Type a browser sniffs the body, and a string that looks
   * like markup gets rendered as HTML — so a handler echoing anything
   * user-supplied through res.send() was an XSS. Plain text is the default;
   * set a Content-Type first to send HTML on purpose.
   */
  res.send = (data) => {
    if (typeof data === 'object' && !Buffer.isBuffer(data)) {
      return res.json(data)
    }
    if (!res.getHeader('Content-Type')) {
      res.setHeader('Content-Type', Buffer.isBuffer(data) ? 'application/octet-stream' : 'text/plain; charset=utf-8')
    }
    res.end(Buffer.isBuffer(data) ? data : String(data))
  }

  /**
   * Redirect to URL
   */
  res.redirect = (url, statusCode = 302) => {
    res.statusCode = statusCode
    res.setHeader('Location', url)
    res.end()
  }

  next()
}

