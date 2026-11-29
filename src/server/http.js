/**
 * Minimal HTTP Server
 *
 * Zero-dependency HTTP server using Node's built-in http module.
 * Express/Polka-compatible middleware API.
 *
 * The app is a request handler first: `app.handle(req, res)` serves one
 * request, and the `http.Server` that calls it is built only when something
 * asks for it (`app.listen()`, or reading `app.server`). Importing an app
 * therefore constructs no server, which is what lets a serverless function or
 * a Worker drive the same app without a socket.
 */

import { createServer as createHttpServer } from 'node:http'
import { parseQuery } from '../routing/match.js'
import { hooks, HOOKS } from '../hooks/index.js'
import { createRouteTable } from './route-table.js'
import { isEnding } from './response-state.js'
import { inBackground } from './background.js'

/**
 * Create a minimal HTTP server instance
 */
export function createApp(options = {}) {
  const middleware = []
  const routes = createRouteTable()
  const onError = options.onError || defaultErrorHandler
  const onNoMatch = options.onNoMatch || defaultNotFoundHandler

  /**
   * Add global middleware
   */
  function use(...handlers) {
    for (const handler of handlers) {
      if (typeof handler === 'function') {
        middleware.push(handler)
      }
    }
    return app
  }

  /**
   * Register a route
   */
  function addRoute(method, path, ...handlers) {
    routes.add(method, path, { path, handlers })
    return app
  }

  /**
   * Hand an error to onError, and survive onError failing.
   *
   * An error handler that throws — or one that writes headers on a response
   * that has already been sent — used to surface as an unhandled rejection,
   * which takes the whole process down under Node's default policy. One bad
   * request should never cost every other in-flight request its connection.
   */
  async function handleError(err, req, res) {
    // Every error reaches the hook, whichever handler answers it. Not awaited:
    // a slow listener must not hold the response. In the background, so a
    // platform that stops work after the response still lets it finish.
    inBackground('request.error hook', () => hooks.fire(HOOKS.REQUEST_ERROR, { err, req, res }))

    try {
      await onError(err, req, res)
    } catch (handlerError) {
      console.error('Error handler failed:', handlerError)
      try {
        if (!res.headersSent) {
          res.statusCode = 500
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ error: 'Internal Server Error' }))
        } else if (!res.writableEnded) {
          res.destroy()
        }
      } catch {
        // Nothing more can be done for this response.
      }
    }
  }

  /**
   * Run middleware chain
   */
  async function runMiddleware(handlers, req, res) {
    let index = 0

    const next = async (err) => {
      if (err) {
        return handleError(err, req, res)
      }

      if (index >= handlers.length) {
        return
      }

      const handler = handlers[index++]

      try {
        await handler(req, res, next)
      } catch (error) {
        await handleError(error, req, res)
      }
    }

    await next()
  }

  /**
   * Handle incoming request
   */
  async function handleRequest(req, res) {
    // Parse URL using WHATWG URL API
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`)
    req.path = url.pathname || '/'
    req.query = parseQuery(url.searchParams)
    req.params = {}

    if (req.method === 'HEAD') keepContentLength(res)

    // Find matching route. A param that is not valid percent-encoding is the
    // client's error: a plain 400 after the global middleware (so it carries
    // the security headers), not an exception for the error handler to log
    // as a server error.
    let matched
    try {
      matched = routes.match(req.method, req.path)
    } catch (err) {
      if (err?.statusCode !== 400) throw err
      return runMiddleware([...middleware, () => sendBadRequest(res)], req, res)
    }

    if (matched) {
      req.params = matched.params

      // Combine global middleware + route handlers
      const handlers = [...middleware, ...matched.value.handlers]
      await runMiddleware(handlers, req, res)
    } else {
      // Run global middleware first, then 404
      await runMiddleware([...middleware, () => onNoMatch(req, res)], req, res)
    }
  }

  /**
   * Serve one request: middleware, routing and error handling.
   *
   * Resolves when the chain has run and never rejects, so a caller can await
   * it or not. This is the listener of `app.server`, and what a serverless
   * entry calls directly.
   *
   * @param {import('node:http').IncomingMessage} req
   * @param {import('node:http').ServerResponse} res
   * @returns {Promise<void>}
   */
  function handle(req, res) {
    return handleRequest(req, res)
      .catch(err => handleError(err, req, res))
      .catch(err => console.error('Request failed:', err))
  }

  /** Built on first use; see `app.server`. */
  let server = null

  /**
   * The app object
   */
  const app = {
    use,
    handle,

    /**
     * The `http.Server`, created the first time it is read. Reading it is
     * what `listen()` does; `app.server.emit('request', req, res)` keeps
     * working for an entry written against the eager server.
     *
     * @returns {import('node:http').Server}
     */
    get server() {
      if (!server) server = createHttpServer(handle)
      return server
    },

    /** Whether the `http.Server` has been created. */
    get hasServer() {
      return server !== null
    },


    // HTTP method shortcuts
    get: (path, ...handlers) => addRoute('GET', path, ...handlers),
    post: (path, ...handlers) => addRoute('POST', path, ...handlers),
    put: (path, ...handlers) => addRoute('PUT', path, ...handlers),
    patch: (path, ...handlers) => addRoute('PATCH', path, ...handlers),
    delete: (path, ...handlers) => addRoute('DELETE', path, ...handlers),
    head: (path, ...handlers) => addRoute('HEAD', path, ...handlers),
    options: (path, ...handlers) => addRoute('OPTIONS', path, ...handlers),

    /**
     * Start listening
     */
    listen(port, callback) {
      app.server.listen(port, callback)
      return app
    },

    /**
     * Close the server. With none created, there is nothing to close and
     * `callback` is called on the next tick.
     */
    close(callback) {
      if (!server) {
        if (callback) process.nextTick(callback)
        return
      }
      server.close(callback)
    }
  }

  return app
}

/**
 * A plain 400 for a request whose URL cannot be decoded.
 */
function sendBadRequest(res) {
  if (res.headersSent) return
  res.statusCode = 400
  res.setHeader('Content-Type', 'application/json')
  res.end(JSON.stringify({ error: 'Bad Request' }))
}

/**
 * Give a HEAD response the Content-Length its GET would have had.
 *
 * Node drops the body of a HEAD response, and with it the length it would
 * have computed from `res.end(body)`, so a HEAD that ran the GET route went
 * out with no Content-Length at all. A response written in pieces with
 * `res.write()` is chunked on GET too, and is left alone.
 */
function keepContentLength(res) {
  const end = res.end
  const write = res.write
  let streamed = false

  res.write = function (...args) {
    streamed = true
    return write.apply(this, args)
  }

  res.end = function (chunk, encoding, callback) {
    if (!streamed && !res.headersSent && chunk !== undefined && chunk !== null &&
        typeof chunk !== 'function' && res.getHeader('Content-Length') === undefined) {
      const enc = typeof encoding === 'string' ? encoding : 'utf8'
      res.setHeader('Content-Length', Buffer.isBuffer(chunk) || chunk instanceof Uint8Array ? chunk.byteLength : Buffer.byteLength(String(chunk), enc))
    }
    return end.call(this, chunk, encoding, callback)
  }
}

/**
 * The default error handler, shared by createApp and createServer.
 *
 * Answers with the error's status (500 by default) and, outside production,
 * its message. An error after the response has started — a handler that threw
 * after res.json(), a stream that failed mid-body — cannot become an error
 * response: the response is cut off instead, so the client sees a failure
 * rather than a silently truncated body, and nothing calls setHeader on a sent
 * response (which throws ERR_HTTP_HEADERS_SENT).
 *
 * The request.error hook is fired by the app for every error, before this
 * runs, so a custom onError does not lose it.
 *
 * @param {any} err
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 */
export function defaultErrorHandler(err, req, res) {
  console.error('Server error:', err)

  if (isEnding(res)) return

  if (res.headersSent || res.writableEnded) {
    if (!res.writableEnded) res.destroy()
    return
  }

  const statusCode = err?.statusCode || err?.status || 500
  const message = process.env.NODE_ENV === 'production'
    ? 'Internal Server Error'
    : err?.message

  res.statusCode = statusCode
  res.setHeader('Content-Type', 'application/json')
  res.end(JSON.stringify({ error: message }))
}

/**
 * The default 404 handler, shared by createApp and createServer.
 *
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 */
export function defaultNotFoundHandler(req, res) {
  if (res.headersSent) return

  res.statusCode = 404
  res.setHeader('Content-Type', 'application/json')
  res.end(JSON.stringify({ error: 'Not Found' }))
}
