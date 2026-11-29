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
export function renderMail(name: string, data?: any, dir?: string | string[]): {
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
