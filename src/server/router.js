/**
 * Router: a builder for the app's route table.
 *
 * Features:
 * - Route registration (GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS)
 * - Route groups with shared prefix/middleware
 * - Per-route middleware
 * - Named routes for URL generation
 *
 * A Router does not serve requests. `applyTo(app)` registers its routes in
 * createApp's route table, and from then on every route added to the router
 * goes straight into that table too. Matching — params, the HEAD fallback to
 * GET — happens in one place, ./route-table.js; `match()` here builds a table
 * from the routes only when it is called, for tests and tooling.
 */

import { normalizePath } from '../routing/match.js'
import { createRouteTable } from './route-table.js'

const METHODS = ['get', 'post', 'put', 'patch', 'delete', 'head', 'options']

export class Router {
  /** Apps this router has been applied to; later routes are fed to them. */
  #apps = new Set()

  /** A route table for match(), built on demand and dropped on change. */
  #table = null

  constructor(options = {}) {
    this.prefix = options.prefix || ''
    this.middleware = options.middleware || []
    this.routes = []
    this.namedRoutes = new Map()
    this.groups = []
  }

  /**
   * Register a route
   */
  #addRoute(method, path, ...handlers) {
    const fullPath = this.#normalizePath(this.prefix + path)

    // Last handler is the main handler, rest are middleware
    const mainHandler = handlers.pop()

    // The route name is a string among the remaining arguments. Pull it out
    // wherever it appears rather than only at index 0: `resource()` emits the
    // name after any middleware, and leaving a string in the chain means it is
    // later invoked as a middleware function and throws "fn is not a function".
    let name = null
    const routeMiddleware = []
    for (const arg of handlers) {
      if (typeof arg === 'string') {
        if (name === null) name = arg
        continue
      }
      routeMiddleware.push(arg)
    }

    this.#register({
      method: method.toUpperCase(),
      path: fullPath,
      middleware: [...this.middleware, ...routeMiddleware],
      handler: mainHandler,
      name
    })

    return this
  }

  /**
   * Record a route, and hand it to every app this router feeds.
   */
  #register(route) {
    this.routes.push(route)
    this.#table = null

    if (route.name) {
      this.namedRoutes.set(route.name, route)
    }

    for (const app of this.#apps) {
      addToApp(app, route)
    }
  }

  /**
   * Normalize path - ensure leading slash, no trailing slash
   */
  #normalizePath(path) {
    return normalizePath(path)
  }

  /**
   * HTTP method shortcuts
   */
  get(path, ...handlers) {
    return this.#addRoute('get', path, ...handlers)
  }

  post(path, ...handlers) {
    return this.#addRoute('post', path, ...handlers)
  }

  put(path, ...handlers) {
    return this.#addRoute('put', path, ...handlers)
  }

  patch(path, ...handlers) {
    return this.#addRoute('patch', path, ...handlers)
  }

  delete(path, ...handlers) {
    return this.#addRoute('delete', path, ...handlers)
  }

  head(path, ...handlers) {
    return this.#addRoute('head', path, ...handlers)
  }

  options(path, ...handlers) {
    return this.#addRoute('options', path, ...handlers)
  }

  /**
   * Register route for all methods
   */
  all(path, ...handlers) {
    for (const method of METHODS) {
      this.#addRoute(method, path, ...handlers)
    }
    return this
  }

  /**
   * Create a route group with shared prefix and/or middleware
   *
   * Usage:
   *   router.group('/admin', adminAuth, (group) => {
   *     group.get('/users', listUsers)
   *     group.get('/users/:id', showUser)
   *   })
   */
  group(prefix, ...args) {
    const callback = args.pop()
    const groupMiddleware = args

    const group = new Router({
      prefix: this.prefix + prefix,
      middleware: [...this.middleware, ...groupMiddleware]
    })

    callback(group)

    // Merge group routes into this router (and so into any app it feeds)
    for (const route of group.routes) {
      this.#register(route)
    }

    return this
  }

  /**
   * Add middleware to all routes in this router
   */
  use(...middleware) {
    this.middleware.push(...middleware)
    return this
  }

  /**
   * Generate URL for a named route
   *
   * Usage:
   *   router.route('users.show', { id: 1 }) // => '/users/1'
   */
  route(name, params = {}) {
    const route = this.namedRoutes.get(name)
    if (!route) {
      throw new Error(`Route '${name}' not found`)
    }

    // Encoded, so a value with a slash or a space still round-trips through
    // the matcher, which decodes it.
    return route.path.replace(/:(\w+)/g, (whole, key) =>
      Object.hasOwn(params, key) ? encodeURIComponent(String(params[key])) : whole
    )
  }

  /**
   * Match a request to a route: `{ route, params }` or null.
   *
   * Uses the same table and rules as the app — first registered wins, and
   * HEAD falls back to GET.
   */
  match(method, path) {
    if (!this.#table) {
      this.#table = createRouteTable()
      for (const route of this.routes) this.#table.add(route.method, route.path, route)
    }
    const found = this.#table.match(method, path)
    return found ? { route: found.value, params: found.params } : null
  }

  /**
   * Register this router's routes in an app's route table.
   *
   * Routes added to the router afterwards are registered in the app as they
   * are added, so a router handed out before or after applyTo() behaves the
   * same. Applying the same router to the same app twice is a no-op.
   */
  applyTo(app) {
    if (this.#apps.has(app)) return app
    this.#apps.add(app)

    for (const route of this.routes) {
      addToApp(app, route)
    }

    return app
  }

  /**
   * Get all registered routes (for debugging/listing)
   */
  getRoutes() {
    return this.routes.map(r => ({
      method: r.method,
      path: r.path,
      name: r.name,
      middlewareCount: r.middleware.length
    }))
  }
}

/**
 * Resource routing helper - generates CRUD routes
 *
 * Usage:
 *   router.resource('/users', UserController)
 *
 * Generates:
 *   GET    /users          -> index
 *   GET    /users/:id      -> show
 *   POST   /users          -> create
 *   PUT    /users/:id      -> update
 *   DELETE /users/:id      -> destroy
 */
Router.prototype.resource = function(path, controller, options = {}) {
  const name = options.name || path.replace(/^\//, '').replace(/\//g, '.')
  const only = options.only || ['index', 'show', 'create', 'update', 'destroy']
  const middleware = options.middleware || []

  if (only.includes('index') && controller.index) {
    this.get(path, ...middleware, `${name}.index`, controller.index)
  }
  if (only.includes('show') && controller.show) {
    this.get(`${path}/:id`, ...middleware, `${name}.show`, controller.show)
  }
  if (only.includes('create') && controller.create) {
    this.post(path, ...middleware, `${name}.create`, controller.create)
  }
  if (only.includes('update') && controller.update) {
    this.put(`${path}/:id`, ...middleware, `${name}.update`, controller.update)
  }
  if (only.includes('destroy') && controller.destroy) {
    this.delete(`${path}/:id`, ...middleware, `${name}.destroy`, controller.destroy)
  }

  return this
}

/**
 * Create a new router instance
 *
 * @param {Object} [options]
 * @returns {Router}
 */
export function createRouter(options) {
  return new Router(options)
}

/**
 * Register one route in an app (createApp, or anything with the same
 * `app.get(path, ...handlers)` shape).
 */
function addToApp(app, route) {
  const handlers = [...route.middleware, route.handler].map(wrapAsync)
  app[route.method.toLowerCase()](route.path, ...handlers)
}

/**
 * Pass an async handler's rejection to next(), and return its promise.
 *
 * createApp already catches both, so for it this only keeps the promise
 * flowing: the chain awaits the handler, and a middleware that does
 * `await next()` sees the route finish before it continues. The catch is for
 * Express-style apps, which do not handle a rejected handler themselves.
 */
function wrapAsync(fn) {
  return (req, res, next) => {
    const result = fn(req, res, next)
    if (result && typeof result.then === 'function') {
      return Promise.resolve(result).catch(next)
    }
    return result
  }
}
