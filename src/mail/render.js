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
 * A template source: given a file name (`welcome.txt`), its contents, or
 * null/undefined when it has no such file. Synchronous, so renderMail stays
 * synchronous for every caller.
 *
 * @typedef {(file: string) => string | null | undefined} MailTemplateSource
 */

/**
 * A source over an object of file names to contents, for a runtime with no
 * disk to read templates from. A bundler fills the object, e.g. Vite's
 * `import.meta.glob('./mail/*', { query: '?raw', import: 'default', eager: true })`
 * (its keys are paths; only the file name after the last `/` is matched) or
 * wrangler's Text module rule.
 *
 * @param {Record<string, string>} files
 * @returns {MailTemplateSource}
 */
export function mailTemplates(files) {
  const byName = new Map()
  for (const [path, contents] of Object.entries(files)) {
    byName.set(path.slice(path.lastIndexOf('/') + 1), contents)
  }
  return (file) => byName.get(file)
}

/**
 * A source over a directory on disk, relative to cwd. What a string entry in
 * renderMail's list means.
 *
 * @param {string} dir
 * @returns {MailTemplateSource}
 */
export function mailDirectory(dir) {
  const base = resolve(process.cwd(), dir)
  return (file) => {
    const path = join(base, file)
    return existsSync(path) ? readFileSync(path, 'utf8') : null
  }
}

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
 * An entry may also be a source function instead of a directory (see
 * mailTemplates), for a runtime where the templates are bundled rather than
 * on disk.
 *
 * @param {string} name
 * @param {Object} [data] - values for {{placeholders}}
 * @param {string | MailTemplateSource | Array<string | MailTemplateSource>} [dir] -
 *   template directory or source, or several in priority order; relative paths
 *   resolve against cwd
 * @returns {{ text?: string, html?: string }}
 */
export function renderMail(name, data = {}, dir = 'mail') {
  const entries = Array.isArray(dir) ? dir : [dir]
  if (entries.length === 0) throw new TypeError('renderMail needs at least one template directory')
  const sources = entries.map((entry) => {
    if (typeof entry === 'function') return entry
    if (typeof entry === 'string') return mailDirectory(entry)
    throw new TypeError('renderMail takes directories or template sources')
  })
  const find = (ext) => {
    for (const source of sources) {
      const contents = source(`${name}.${ext}`)
      if (contents != null) return String(contents)
    }
    return null
  }
  const out = {}

  const text = find('txt')
  const html = find('html')

  // Escaping applies to the HTML part only — turning & into &amp; in a plain
  // text body would corrupt any URL carrying a query string.
  if (text != null) out.text = interpolate(text, data, false)
  if (html != null) out.html = interpolate(html, data, true)

  if (text == null && html == null) {
    const where = entries.map((d) => (typeof d === 'string' ? `${d}/` : 'a template source')).join(', ')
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
