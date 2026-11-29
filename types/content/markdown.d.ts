/**
 * Render Markdown to HTML.
 *
 * @param {string} source
 * @param {Object} [options]
 * @param {string[]} [options.schemes] - URL schemes permitted in links/images
 * @param {boolean} [options.headingIds] - add `id` to headings for anchors
 * @param {(text: string) => string} [options.slugify]
 * @param {string} [options.idPrefix] - prepended to heading ids; defaults to
 *   `user-content-` (the sanitizer's prefix, so ids survive it unchanged), `''`
 *   for bare slugs. `[x](#slug)` links to a heading are rewritten to match.
 * @returns {string} HTML. Contains only tags this module emits.
 */
export function renderMarkdown(source: string, options?: {
    schemes?: string[];
    headingIds?: boolean;
    slugify?: (text: string) => string;
    idPrefix?: string;
}): string;
export { renderInlines, defaultSlugify } from "./markdown-inlines.js";
