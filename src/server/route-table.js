/**
 * The route table: one list per HTTP method, matched in registration order.
 *
 * This is the only place server routes are compiled and matched. createApp
 * keeps one for the requests it serves; a Router that is not attached to an
 * app builds one on demand when its match() is called.
 */

import { compileRoute } from '../routing/match.js'

/** The methods a route can be registered for. */
export const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']

/**
 * Create an empty route table.
 *
 * `add(method, path, value)` stores any value against a compiled path.
 * `match(method, pathname)` returns `{ value, params }` for the first route
 * registered for the method, or null. A HEAD request with no HEAD route of
 * its own runs the GET route; Node sends no body for HEAD, so only the
 * headers go out.
 *
 * A param that is not valid percent-encoding throws an error with
 * `statusCode: 400` from match().
 */
export function createRouteTable() {
  /** @type {Map<string, Array<{ matcher: ReturnType<typeof compileRoute>, value: any }>>} */
  const byMethod = new Map(METHODS.map((method) => [method, []]))

  function find(method, pathname) {
    for (const route of byMethod.get(method) || []) {
      const params = route.matcher.match(pathname)
      if (params) return { value: route.value, params }
    }
    return null
  }

  return {
    /**
     * @param {string} method
     * @param {string} path
     * @param {any} value
     */
    add(method, path, value) {
      const list = byMethod.get(method.toUpperCase())
      if (!list) throw new Error(`Unsupported HTTP method: ${method}`)
      list.push({ matcher: compileRoute(path), value })
    },

    /**
     * @param {string} method
     * @param {string} pathname
     * @returns {{ value: any, params: Record<string, string> } | null}
     */
    match(method, pathname) {
      const upper = method.toUpperCase()
      const found = find(upper, pathname)
      if (found || upper !== 'HEAD') return found
      return find('GET', pathname)
    }
  }
}
