/**
 * Responses whose end() has been called but not yet flushed.
 *
 * The request.after hook runs between a handler calling res.end() and the
 * bytes going out, so for that window neither headersSent nor writableEnded is
 * true — and an error thrown in it looked like a response nobody had answered.
 * The error handler then wrote a second response into the same socket.
 */
const endingResponses = new WeakSet()

/**
 * Record that `res.end()` has been called.
 *
 * @param {object} res
 */
export function markEnding(res) {
  endingResponses.add(res)
}

/**
 * Whether `res.end()` has been called, flushed or not.
 *
 * @param {object} res
 * @returns {boolean}
 */
export function isEnding(res) {
  return endingResponses.has(res)
}
