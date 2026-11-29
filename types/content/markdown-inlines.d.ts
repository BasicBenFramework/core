export function normalizeLabel(label: any): any;
/**
 * Resolve backslash escapes and entities outside inline parsing.
 *
 * URLs, titles and code-fence info strings never reach the inline parser, so
 * they need their own pass — otherwise `[x](/f&ouml;&ouml;)` links to a path
 * spelled with a literal ampersand.
 */
export function unescape(text: any): string;
/**
 * Parse and render the inline content of one block.
 *
 * @param {string} text
 * @param {Object} context
 * @returns {string} HTML
 */
export function renderInlines(text: string, context: any): string;
/** Remove inline markers, for heading slugs. */
export function stripInlineMarkup(text: any): any;
/**
 * Turn a title into a URL slug.
 *
 * @param {string} text
 * @returns {string}
 */
export function defaultSlugify(text: string): string;
/** CommonMark caps link labels at 999 characters. */
export const MAX_LABEL_LENGTH: 999;
