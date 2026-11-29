/**
 * Mail templates.
 *
 * `{{token}}` substitution over files in a directory — the same mechanism the
 * scaffolding stubs use. No template engine, because the alternative to one is
 * a dozen lines rather than a dependency.
 */

import { readFileSync, existsSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { escapeHtml } from '../content/escape.js'

/**
 * Render the text and HTML parts of a named template.
 *
 * Looks for `<dir>/<name>.txt` and `<dir>/<name>.html`; either may be absent.
 *
 * `dir` may be a list, searched in order, which is how an app layers its own
 * templates over a package's: `renderMail('welcome', data, ['mail', cmsMailDir])`.
 * Each part is looked up on its own, so the first directory with
 * `<name>.txt` supplies the text and the first with `<name>.html` the HTML.
 * An override can replace the HTML alone and keep the package's text.
 *
 * @param {string} name
 * @param {Object} [data] - values for {{placeholders}}
 * @param {string | string[]} [dir] - template directory, or directories in
 *   priority order; relative paths resolve against cwd
 * @returns {{ text?: string, html?: string }}
 */
export function renderMail(name, data = {}, dir = 'mail') {
  const dirs = Array.isArray(dir) ? dir : [dir]
  if (dirs.length === 0) throw new TypeError('renderMail needs at least one template directory')
  const bases = dirs.map((d) => resolve(process.cwd(), d))
  const find = (ext) => bases.map((base) => join(base, `${name}.${ext}`)).find((file) => existsSync(file))
  const out = {}

  const text = find('txt')
  const html = find('html')

  // Escaping applies to the HTML part only — turning & into &amp; in a plain
  // text body would corrupt any URL carrying a query string.
  if (text) out.text = interpolate(readFileSync(text, 'utf8'), data, false)
  if (html) out.html = interpolate(readFileSync(html, 'utf8'), data, true)

  if (!text && !html) {
    const where = dirs.map((d) => `${d}/`).join(', ')
    throw new Error(`No mail template named "${name}" in ${where} (expected ${name}.txt or ${name}.html)`)
  }

  return out
}

/**
 * Replace {{key}} with its value.
 *
 * HTML escaping is applied to values substituted into an HTML template, since a
 * name or a subject can come from user input. Use {{{key}}} to opt out where
 * the value is known-safe markup.
 *
 * @param {string} template
 * @param {Object} data
 * @param {boolean} [escape]
 * @returns {string}
 */
export function interpolate(template, data = {}, escape = true) {
  return String(template)
    // Triple braces first, so they are not eaten by the double-brace pass.
    .replace(/\{\{\{\s*([\w.]+)\s*\}\}\}/g, (_match, key) => String(lookup(data, key) ?? ''))
    .replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_match, key) => {
      const value = lookup(data, key)
      if (value === undefined || value === null) return ''
      return escape ? escapeHtml(String(value)) : String(value)
    })
}

function lookup(data, path) {
  return path.split('.').reduce((acc, key) => (acc == null ? acc : acc[key]), data)
}
