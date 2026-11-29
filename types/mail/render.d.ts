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
export function mailTemplates(files: Record<string, string>): MailTemplateSource;
/**
 * A source over a directory on disk, relative to cwd. What a string entry in
 * renderMail's list means.
 *
 * @param {string} dir
 * @returns {MailTemplateSource}
 */
export function mailDirectory(dir: string): MailTemplateSource;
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
export function renderMail(name: string, data?: any, dir?: string | MailTemplateSource | Array<string | MailTemplateSource>): {
    text?: string;
    html?: string;
};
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
export function interpolate(template: string, data?: any, escape?: boolean): string;
/**
 * A template source: given a file name (`welcome.txt`), its contents, or
 * null/undefined when it has no such file. Synchronous, so renderMail stays
 * synchronous for every caller.
 */
export type MailTemplateSource = (file: string) => string | null | undefined;
