/**
 * BasicBen Server
 *
 * Zero-dependency HTTP server with custom router, middleware, and auto-loading.
 * Includes a hook system for extensibility.
 */

import { createApp, defaultNotFoundHandler } from './http.js'
import { createRouter } from './router.js'
import { spaFallback } from './static.js'
import { loadRoutes, loadConfig, setConfig } from './loader.js'
import { settleBackground } from './background.js'
import { hooks, HOOKS } from '../hooks/index.js'
import { assertAppKey } from './app-key.js'
import { useCoreMiddleware } from './core-middleware.js'

/**
 * Create a BasicBen server instance.
 *
 * `config` is the app's config, given rather than found: it is installed with
 * setConfig() before anything reads it, so the database, mail and storage see
 * it too. That is the form for a bundle (a Worker, a serverless function),
 * where `basicben.config.js` cannot be imported from cwd at run time:
 *
 *   import config from './basicben.config.js'
 *   const app = await createServer({ config })
 *
 * Without it, the file is read as before. Every other option overrides the
 * config for the server only.
 *
 * @param {Record<string, any> & { config?: Record<string, any> | Promise<Record<string, any>> }} [options]
 */
export async function createServer(options = {}) {
  const { config: given, ...overrides } = options
  if (given !== undefined) setConfig(given)

  const config = await loadConfig()
  const mergedConfig = { ...defaultConfig, ...config, ...overrides }

  // Fail at boot, not on the first signed upload: production without a real
  // APP_KEY would otherwise run until something needs to sign.
  assertAppKey()

  // Fire server.starting hook
  await hooks.fire(HOOKS.SERVER_STARTING, { config: mergedConfig })

  const staticConfig = mergedConfig.static === true ? {} : (mergedConfig.static || {})
  const notFoundHandler = mergedConfig.onNoMatch || defaultNotFoundHandler

  // The SPA fallback has to sit in onNoMatch rather than the middleware chain:
  // static middleware runs before routes are matched, so a fallback there would
  // answer API requests with the app shell.
  const onNoMatch = mergedConfig.static && staticConfig.spa
    ? spaFallback(staticConfig, notFoundHandler)
    : notFoundHandler

  const app = createApp({
    onError: mergedConfig.onError,
    onNoMatch
  })

  await useCoreMiddleware(app, mergedConfig)

  // The app's own router. It is applied below, after the loaded route files,
  // and stays attached: a route added to app.router later still goes live.
  const router = createRouter()
  app.router = router

  // Load routes
  if (mergedConfig.autoloadRoutes !== false) {
    const loadedRouter = await loadRoutes(mergedConfig.routesDir)
    loadedRouter.applyTo(app)
  }

  router.applyTo(app)

  // `server.started` used to fire only from app.start(), and nothing calls
  // app.start() — both the TypeScript template's entry and the generated
  // production entry call app.listen() directly. So the hook never fired in any
  // real app, including for anything listening for it.
  //
  // Wrapping listen() means it fires however the server is started, including
  // from a hand-written entry. The flag stops it firing twice when app.start()
  // is used, since that calls listen() underneath.
  const nativeListen = app.listen.bind(app)
  let announced = false

  const announceStarted = async (port) => {
    if (announced) return
    announced = true

    await hooks.fire(HOOKS.SERVER_STARTED, { port, config: mergedConfig })
  }

  app.listen = (port, callback) => {
    return nativeListen(port, async (err) => {
      if (!err) await announceStarted(port)
      if (callback) callback(err)
    })
  }

  /**
   * Start the server
   */
  app.start = async (port, callback) => {
    const listenPort = port || mergedConfig.port || 3001

    return new Promise((resolve, reject) => {
      app.listen(listenPort, async (err) => {
        if (err) {
          reject(err)
          return
        }

        if (callback) callback()
        resolve(app)
      })
    })
  }

  /**
   * Stop the server gracefully
   */
  app.stop = async () => {
    await hooks.fire(HOOKS.SERVER_STOPPING, {})

    // Background work (a mail, a webhook) finishes before the process is let
    // go, within reason.
    if (!(await settleBackground(STOP_GRACE_MS))) {
      console.warn(`Stopping with background work still running after ${STOP_GRACE_MS / 1000}s`)
    }

    if (app.hasServer) {
      return new Promise((resolve) => {
        app.close(() => resolve())
      })
    }
  }

  // Expose hooks on app, so a handler can fire or listen without an import.
  app.hooks = hooks

  return app
}

/** How long stop() waits for background work. */
const STOP_GRACE_MS = 10_000

/**
 * Default configuration
 */
const defaultConfig = {
  port: 3001,
  cors: true,
  bodyParser: { limit: '1mb' },
  static: { dir: 'public' },
  routesDir: 'src/routes',
  middlewareDir: 'src/middleware',
  autoloadRoutes: true,
  autoloadMiddleware: true
}

// Re-export components
export { addResponseHelpers, redirectTrailingSlash } from './core-middleware.js'
export { createApp } from './http.js'
export { Router, createRouter } from './router.js'
export { bodyParser, json } from './body-parser.js'
export { cors } from './cors.js'
export { securityHeaders, DEFAULT_SECURITY_HEADERS } from './security-headers.js'
export { appKey, assertAppKey } from './app-key.js'
export { loadRoutes, loadMiddleware, loadConfig, setConfig } from './loader.js'
export { inBackground, setWaitUntil, runWithWaitUntil, settleBackground } from './background.js'
export { serveStatic, spaFallback, fileSource, memorySource } from './static.js'
export { hooks, HOOKS } from '../hooks/index.js'
