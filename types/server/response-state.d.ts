/**
 * Record that `res.end()` has been called.
 *
 * @param {object} res
 */
export function markEnding(res: object): void;
/**
 * Whether `res.end()` has been called, flushed or not.
 *
 * @param {object} res
 * @returns {boolean}
 */
export function isEnding(res: object): boolean;
