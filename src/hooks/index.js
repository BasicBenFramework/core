/**
 * Hook System for BasicBen CMS
 *
 * Provides WordPress-like action and filter hooks for extensibility.
 * Plugins can register callbacks that fire at specific points.
 */

// Refuses to load beside another copy of the framework: see one-copy.js.
import '../one-copy.js'

/**
 * Hook Manager - Central registry for all hooks
 *
 * @example
 * // Register a hook callback
 * hooks.on('server.started', async (ctx) => {
 *   console.log('Server is ready!')
 * })
 *
 * // Fire all callbacks for a hook (action)
 * await hooks.fire('server.started', { port: 3000 })
 *
 * // Filter data through callbacks
 * const html = await hooks.filter('content.render', rawHtml, { post })
 */
export class HookManager {
  constructor() {
    /** @type {Map<string, Array<{callback: Function, priority: number, name?: string}>>} */
    this.hooks = new Map()
  }

  /**
   * Register a callback for a hook
   *
   * @param {string} hook - Hook name (e.g., 'server.started')
   * @param {Function} callback - Function to call when hook fires
   * @param {Object} [options] - Options
   * @param {number} [options.priority] - Lower numbers run first (default: 10)
   * @param {string} [options.name] - Name, used in the error a throwing listener logs
   * @returns {this}
   */
  on(hook, callback, options = {}) {
    const { priority = 10, name } = options

    if (typeof callback !== 'function') {
      throw new Error(`Hook callback must be a function, got ${typeof callback}`)
    }

    if (!this.hooks.has(hook)) {
      this.hooks.set(hook, [])
    }

    const callbacks = this.hooks.get(hook)
    callbacks.push({ callback, priority, name })

    // Keep sorted by priority (lower numbers first)
    callbacks.sort((a, b) => a.priority - b.priority)

    return this
  }

  /**
   * Remove a callback from a hook
   *
   * @param {string} hook - Hook name
   * @param {Function|string} callbackOrName - The callback function or its name
   * @returns {boolean} - Whether a callback was removed
   */
  off(hook, callbackOrName) {
    if (!this.hooks.has(hook)) {
      return false
    }

    const callbacks = this.hooks.get(hook)
    const initialLength = callbacks.length

    const filtered = callbacks.filter(item => {
      if (typeof callbackOrName === 'function') {
        return item.callback !== callbackOrName
      }
      return item.name !== callbackOrName
    })

    this.hooks.set(hook, filtered)
    return filtered.length < initialLength
  }

  /**
   * Fire all callbacks for a hook (action pattern)
   * Callbacks are executed in priority order.
   *
   * @param {string} hook - Hook name
   * @param {Object} context - Context object passed to callbacks
   * @returns {Promise<void>}
   */
  async fire(hook, context = {}) {
    if (!this.hooks.has(hook)) {
      return
    }

    const callbacks = this.hooks.get(hook)

    for (const { callback, name } of callbacks) {
      try {
        await callback(context)
      } catch (err) {
        // One broken callback must not stop the others, or a single bad
        // listener silently disables every other listener on the same hook.
        reportHookError(hook, name, err)
      }
    }
  }

  /**
   * Fire callbacks that transform data (filter pattern)
   * Each callback receives the value from the previous callback.
   *
   * @param {string} hook - Hook name
   * @param {*} value - Initial value to filter
   * @param {Object} context - Additional context passed to callbacks
   * @param {Object} [options]
   * @param {boolean} [options.strict] - Rethrow a listener's error instead of
   *   logging it and carrying on. For filters that guard a write: a guard
   *   that throws must refuse the write, not be skipped and let it through.
   * @returns {Promise<*>} - Filtered value
   */
  async filter(hook, value, context = {}, options = {}) {
    if (!this.hooks.has(hook)) {
      return value
    }

    const callbacks = this.hooks.get(hook)
    let filteredValue = value

    for (const { callback, name } of callbacks) {
      try {
        const result = await callback(filteredValue, context)
        // Only update if callback returns a value
        if (result !== undefined) {
          filteredValue = result
        }
      } catch (err) {
        if (options.strict) throw err
        // The value from before this callback carries on, so a broken filter
        // costs its own contribution and nothing else.
        reportHookError(hook, name, err)
      }
    }

    return filteredValue
  }

  /**
   * Check if a hook has any registered callbacks
   *
   * @param {string} hook - Hook name
   * @returns {boolean}
   */
  has(hook) {
    return this.hooks.has(hook) && this.hooks.get(hook).length > 0
  }

  /**
   * Get the count of callbacks for a hook
   *
   * @param {string} hook - Hook name
   * @returns {number}
   */
  count(hook) {
    if (!this.hooks.has(hook)) {
      return 0
    }
    return this.hooks.get(hook).length
  }

  /**
   * Get all registered hook names
   *
   * @returns {string[]}
   */
  list() {
    return Array.from(this.hooks.keys())
  }

  /**
   * Clear all callbacks for a hook (or all hooks)
   *
   * @param {string} [hook] - Optional hook name. If omitted, clears all hooks.
   * @returns {this}
   */
  clear(hook) {
    if (hook) {
      this.hooks.delete(hook)
    } else {
      this.hooks.clear()
    }
    return this
  }

  /**
   * Register multiple hooks at once from an object
   *
   * @param {Object<string, Function>} hookMap - Object mapping hook names to callbacks
   * @param {Object} [options] - Options passed to each registration
   * @returns {this}
   */
  registerMany(hookMap, options = {}) {
    for (const [hook, callback] of Object.entries(hookMap)) {
      this.on(hook, callback, options)
    }
    return this
  }
}

// Global hook manager instance
/**
 * Report a callback that threw.
 *
 * A hook error used to surface as `Error in hook "request.before": x` with no
 * indication of *which* listener was at fault — with several on one hook
 * listening to the same hook, that is not enough to act on. Callbacks are
 * every listener is registered with a name, so it is available; it just was not
 * being used.
 *
 * The stack is kept on the error rather than printed, so a caller that wants
 * the detail can have it without every request logging twenty lines.
 */
function reportHookError(hook, name, err) {
  const source = name ? ` (${name})` : ''

  console.error(`Hook "${hook}"${source} threw: ${err.message}`)

  if (process.env.BASICBEN_DEBUG_HOOKS) {
    console.error(err.stack)
  }
}

export const hooks = new HookManager()

/**
 * Hook names as constants.
 *
 * The server, request, content-render, media and mail names are fired by core
 * itself. The rest (content save/delete, post, page, comment, auth, admin and
 * email-verification) are a CMS's vocabulary that core has never fired: they
 * are kept so existing imports work, and are deprecated. An app should declare
 * its own hook names, next to the code that fires them; core supplies only the
 * mechanism (`hooks`, `HookManager`). Hook names are plain strings, so moving
 * to an app-owned constant changes nothing at runtime.
 */
export const HOOKS = {
  // Server lifecycle
  SERVER_STARTING: 'server.starting',
  SERVER_STARTED: 'server.started',
  SERVER_STOPPING: 'server.stopping',

  // Request lifecycle
  REQUEST_BEFORE: 'request.before',
  REQUEST_AFTER: 'request.after',
  REQUEST_ERROR: 'request.error',

  // Content hooks
  CONTENT_RENDER: 'content.render',
  /** @deprecated Core never fires this; it names a CMS event. Apps should own their hook names; see HOOKS. */
  CONTENT_SAVE: 'content.save',
  /** @deprecated Core never fires this; it names a CMS event. Apps should own their hook names; see HOOKS. */
  CONTENT_DELETE: 'content.delete',

  // Post hooks
  /** @deprecated Core never fires this; it names a CMS event. Apps should own their hook names; see HOOKS. */
  POST_CREATING: 'post.creating',
  /** @deprecated Core never fires this; it names a CMS event. Apps should own their hook names; see HOOKS. */
  POST_CREATED: 'post.created',
  /** @deprecated Core never fires this; it names a CMS event. Apps should own their hook names; see HOOKS. */
  POST_UPDATING: 'post.updating',
  /** @deprecated Core never fires this; it names a CMS event. Apps should own their hook names; see HOOKS. */
  POST_UPDATED: 'post.updated',
  /** @deprecated Core never fires this; it names a CMS event. Apps should own their hook names; see HOOKS. */
  POST_DELETING: 'post.deleting',
  /** @deprecated Core never fires this; it names a CMS event. Apps should own their hook names; see HOOKS. */
  POST_DELETED: 'post.deleted',

  // Page hooks
  /** @deprecated Core never fires this; it names a CMS event. Apps should own their hook names; see HOOKS. */
  PAGE_CREATING: 'page.creating',
  /** @deprecated Core never fires this; it names a CMS event. Apps should own their hook names; see HOOKS. */
  PAGE_CREATED: 'page.created',
  /** @deprecated Core never fires this; it names a CMS event. Apps should own their hook names; see HOOKS. */
  PAGE_UPDATING: 'page.updating',
  /** @deprecated Core never fires this; it names a CMS event. Apps should own their hook names; see HOOKS. */
  PAGE_UPDATED: 'page.updated',
  /** @deprecated Core never fires this; it names a CMS event. Apps should own their hook names; see HOOKS. */
  PAGE_DELETING: 'page.deleting',
  /** @deprecated Core never fires this; it names a CMS event. Apps should own their hook names; see HOOKS. */
  PAGE_DELETED: 'page.deleted',

  // Comment hooks
  /** @deprecated Core never fires this; it names a CMS event. Apps should own their hook names; see HOOKS. */
  COMMENT_CREATING: 'comment.creating',
  /** @deprecated Core never fires this; it names a CMS event. Apps should own their hook names; see HOOKS. */
  COMMENT_CREATED: 'comment.created',
  /** @deprecated Core never fires this; it names a CMS event. Apps should own their hook names; see HOOKS. */
  COMMENT_APPROVED: 'comment.approved',
  /** @deprecated Core never fires this; it names a CMS event. Apps should own their hook names; see HOOKS. */
  COMMENT_DELETED: 'comment.deleted',

  // Auth hooks
  /** @deprecated Core never fires this; it names a CMS event. Apps should own their hook names; see HOOKS. */
  AUTH_LOGIN: 'auth.login',
  /** @deprecated Core never fires this; it names a CMS event. Apps should own their hook names; see HOOKS. */
  AUTH_LOGOUT: 'auth.logout',
  /** @deprecated Core never fires this; it names a CMS event. Apps should own their hook names; see HOOKS. */
  AUTH_REGISTER: 'auth.register',

  // Admin hooks
  /** @deprecated Core never fires this; it names a CMS event. Apps should own their hook names; see HOOKS. */
  ADMIN_MENU: 'admin.menu',
  /** @deprecated Core never fires this; it names a CMS event. Apps should own their hook names; see HOOKS. */
  ADMIN_DASHBOARD: 'admin.dashboard',
  /** @deprecated Core never fires this; it names a CMS event. Apps should own their hook names; see HOOKS. */
  ADMIN_INIT: 'admin.init',

  // Media hooks
  MEDIA_UPLOADING: 'media.uploading',
  MEDIA_UPLOADED: 'media.uploaded',
  MEDIA_DELETED: 'media.deleted',

  // Mail hooks. MAIL_SENDING is a filter: return the message to alter it, or
  // set cancelled to suppress the send.
  MAIL_SENDING: 'mail.sending',
  MAIL_SENT: 'mail.sent',
  MAIL_FAILED: 'mail.failed',

  // Verification hooks
  /** @deprecated Core never fires this; it names a CMS event. Apps should own their hook names; see HOOKS. */
  EMAIL_VERIFICATION_SENT: 'email.verification.sent',
  /** @deprecated Core never fires this; it names a CMS event. Apps should own their hook names; see HOOKS. */
  EMAIL_VERIFIED: 'email.verified'
}
