/**
 * Markdown parser.
 *
 * ## Why this is hand-written
 *
 * The framework ships no runtime dependencies, and the usual reason to break
 * that rule here — "a hand-rolled parser is an XSS risk" — has it backwards.
 * CommonMark *requires* raw HTML to pass through verbatim; 64 of the spec's 652
 * cases exist to pin that behaviour down. That is why every off-the-shelf parser
 * tells you to sanitize its output: the hazard is in the mandate, not in the
 * implementation quality.
 *
 * This parser does not implement those 64 cases, deliberately. It escapes
 * everything it reads and emits only tags from its own vocabulary, so the output
 * is safe by construction: there is no code path by which a byte of input
 * becomes a tag. `sanitizeHtml` still runs over the result, but as a second
 * layer rather than the only one.
 *
 * What the dependency would have bought is CommonMark *correctness*, and the
 * pass rate against the real spec suite is recorded in `markdown.test.js` —
 * measured, not asserted.
 *
 * ## Shape
 *
 * Two passes, as CommonMark itself is structured. Blocks first, since block
 * structure is determined by line prefixes and can be found without looking at
 * inline content. Then inlines within each block's text, where emphasis needs
 * the delimiter-stack algorithm to resolve nesting the way readers expect.
 *
 * The passes live in `markdown-blocks.js` and `markdown-inlines.js`; this
 * module is the public entry and owns only `renderMarkdown`.
 */

import { prefixFragmentLinks, DEFAULT_ALLOWED_SCHEMES, DEFAULT_ID_PREFIX } from './sanitize.js'
import { preprocess, extractReferenceDefinitions, parseBlocks, renderBlocks } from './markdown-blocks.js'
import { defaultSlugify } from './markdown-inlines.js'

export { renderInlines, defaultSlugify } from './markdown-inlines.js'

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
export function renderMarkdown(source, options = {}) {
  if (source === null || source === undefined) return ''

  const context = {
    schemes: options.schemes || DEFAULT_ALLOWED_SCHEMES,
    headingIds: options.headingIds !== false,
    slugify: options.slugify || defaultSlugify,
    idPrefix: options.idPrefix ?? DEFAULT_ID_PREFIX,
    emittedIds: new Set(),
    refs: Object.create(null),
    usedIds: new Set(),
    idCounters: new Map()
  }

  const lines = preprocess(String(source))
  const withoutRefs = extractReferenceDefinitions(lines, context.refs)
  const blocks = parseBlocks(withoutRefs)

  return prefixFragmentLinks(renderBlocks(blocks, context), context.emittedIds, context.idPrefix)
}
