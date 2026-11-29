/**
 * Work that runs after the response, without the request waiting for it.
 *
 * On a long-running Node server a promise nobody awaits simply finishes. On
 * Workers, Vercel and Netlify the platform may freeze or kill the instance once
 * the response is sent, and the only way to keep it alive for pending work is
 * to hand that work to `waitUntil`. This module is the one place that knows:
 * code calls `inBackground`, and whichever `waitUntil` the platform supplied —
 * if any — is told about it.
 *
 * Two ways to supply one:
 *
 * - `setWaitUntil(fn)`, process-wide, where the platform has a global one:
 *   `import { waitUntil } from 'cloudflare:workers'`, or `@vercel/functions`.
 * - `runWithWaitUntil(fn, callback)`, per request, where the platform hands a
 *   context to each invocation (`ctx.waitUntil` in a fetch handler). It is held
 *   in AsyncLocalStorage, so it follows the request through every await, and it
 *   wins over the process-wide one.
 *
 * Neither set, which is plain Node, the job just runs.
 */

import { AsyncLocalStorage } from 'node:async_hooks'

const requestScope = new AsyncLocalStorage()

/** @type {((promise: Promise<unknown>) => void) | null} */
let globalWaitUntil = null

/** Every job started and not yet settled. */
const pending = new Set()

/**
 * Install a process-wide `waitUntil`. `null` removes it.
 *
 * @param {((promise: Promise<unknown>) => void) | null} fn
 */
export function setWaitUntil(fn) {
  if (fn !== null && typeof fn !== 'function') throw new TypeError('setWaitUntil takes a function or null')
  globalWaitUntil = fn
}

/**
 * Run `callback` with `waitUntil` as the one background work started inside it
 * is handed to. For an adapter that receives a context per request.
 *
 * @template T
 * @param {((promise: Promise<unknown>) => void) | null | undefined} waitUntil
 * @param {() => T} callback
 * @returns {T}
 */
export function runWithWaitUntil(waitUntil, callback) {
  return requestScope.run(typeof waitUntil === 'function' ? waitUntil : null, callback)
}

/**
 * Start `job` now, without waiting for it, and never let it throw.
 *
 * The catch is the point: an unhandled rejection would take a Node process
 * down on its default settings, over an email or a sync. A failure is logged as
 * `[label] failed: <message>`.
 *
 * @param {string} label - names the job in the log line
 * @param {() => unknown} job
 * @returns {Promise<void>} settles when the job does; never rejects
 */
export function inBackground(label, job) {
  const run = Promise.resolve()
    .then(job)
    .then(
      () => {},
      (err) => { console.error(`[${label}] failed:`, err?.message ?? err) }
    )
    .finally(() => { pending.delete(run) })

  pending.add(run)

  const waitUntil = requestScope.getStore() ?? globalWaitUntil
  if (waitUntil) {
    try {
      waitUntil(run)
    } catch (err) {
      // A platform's waitUntil called outside a request throws on some hosts.
      // The job is already running; losing the extension is the lesser harm.
      console.error(`[${label}] waitUntil failed:`, err?.message ?? err)
    }
  }

  return run
}

/**
 * Resolves once every job started so far has settled, including any those
 * jobs start themselves. For tests, and for a graceful shutdown.
 *
 * @param {number} [timeoutMs] - give up waiting after this long, so one job
 *   that never settles (a socket that hangs) cannot hold a shutdown forever
 * @returns {Promise<boolean>} true when everything settled, false on timeout
 */
export async function settleBackground(timeoutMs) {
  const drain = (async () => {
    while (pending.size > 0) {
      await Promise.all([...pending])
    }
    return true
  })()
  if (timeoutMs === undefined) return drain

  let timer
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve(false), timeoutMs)
    timer.unref?.()
  })
  try {
    return await Promise.race([drain, timeout])
  } finally {
    clearTimeout(timer)
  }
}
