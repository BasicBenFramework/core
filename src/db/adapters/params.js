/**
 * Bound-parameter normalisation shared by the database adapters.
 *
 * Every adapter accepts the same shapes: an array of values, a single value,
 * or nothing. An adapter that must coerce values for its driver (node:sqlite
 * rejects booleans, for one) passes a `coerce` function.
 */

/**
 * Normalize params to an array.
 *
 * @param {*} params - An array, a single value, or null/undefined
 * @param {(value: *) => *} [coerce] - Applied to each value
 * @returns {Array<*>}
 */
export function normalizeParams(params, coerce) {
  if (params === undefined || params === null) return []
  const list = Array.isArray(params) ? params : [params]
  return coerce ? list.map(coerce) : list
}
