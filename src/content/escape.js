/**
 * HTML escaping, shared by the content renderer, mail templates and the
 * client's head tags.
 *
 * It has no imports, so the browser bundle can take it without pulling in the
 * sanitizer or anything from Node.
 */

/**
 * Escape text for HTML element content and quoted attribute values.
 *
 * `& < > " '` are all escaped: quotes matter in attribute values, and a bare
 * `'` is escaped because unquoted and single-quoted attributes exist in the
 * wild. `null` and `undefined` become the empty string.
 *
 * @param {unknown} value
 * @returns {string}
 */
export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}
