/**
 * Markdown inline parsing and rendering: the second of the parser's two passes.
 *
 * Runs over each block's text. Emphasis needs the delimiter-stack algorithm to
 * resolve nesting the way readers expect. See `markdown.js` for the design
 * notes, and `markdown-blocks.js` for why every scan here is bounded.
 */

import { escapeHtml } from './escape.js'
import { decodeEntities, isSafeUrl } from './sanitize.js'


/** Deepest inline nesting (emphasis, links) rendered as markup; deeper is text. */
const MAX_INLINE_DEPTH = 100

/**
 * Unescaped parentheses a link destination may nest. commonmark.js uses the
 * same bound; without one, every `](` re-scans the rest of the paragraph.
 */
const MAX_LINK_PAREN_DEPTH = 32

/** CommonMark caps link labels at 999 characters. */
export const MAX_LABEL_LENGTH = 999

export function normalizeLabel(label) {
  return label.trim().replace(/\s+/g, ' ').toLowerCase()
}

/**
 * Resolve backslash escapes and entities outside inline parsing.
 *
 * URLs, titles and code-fence info strings never reach the inline parser, so
 * they need their own pass — otherwise `[x](/f&ouml;&ouml;)` links to a path
 * spelled with a literal ampersand.
 */
export function unescape(text) {
  return decodeEntities(String(text).replace(/\\([!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~])/g, '$1'))
}


/**
 * Two different notions of punctuation, which is not a distinction worth
 * inventing but is one the spec makes.
 *
 * A backslash escapes only ASCII punctuation — `\q` stays a literal backslash
 * followed by q. Emphasis flanking, meanwhile, asks whether the neighbouring
 * character is Unicode punctuation *or symbol*, which is a wider set and
 * includes the very characters (`$ + < = > ^ | ~`) that made escaping look
 * broken when one set was used for both jobs.
 */
const ESCAPABLE = /[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]/
const PUNCTUATION = /[\p{P}\p{S}]/u

/**
 * Parse and render the inline content of one block.
 *
 * @param {string} text
 * @param {Object} context
 * @returns {string} HTML
 */
export function renderInlines(text, context) {
  const nodes = parseInlines(text, context)
  return renderNodes(nodes, context)
}

/**
 * Build a linked list of inline nodes.
 *
 * Emphasis cannot be resolved in a single left-to-right pass — whether a `*`
 * opens or closes depends on what follows it, and which opener a closer pairs
 * with depends on lengths and nesting. So delimiters are recorded as they are
 * seen and matched up afterwards.
 */
function parseInlines(text, context) {
  const head = { type: 'root', next: null, prev: null }
  let tail = head
  /** @type {Array} Delimiter runs, in source order. */
  const delimiters = []
  /**
   * Unmatched `[` and `![`. Openers below `brackets.floor` are inactive: a
   * link closed above them, and links do not nest. Tracking that as a floor
   * rather than a flag on each opener is what keeps closing a link O(1) —
   * flagging them all walked the whole stack once per link.
   */
  const brackets = []
  brackets.floor = 0

  /** Memo for scans that cannot succeed again; see readInlineDestination. */
  const scan = { noCloser: Object.create(null), backtickRuns: null }

  const append = (node) => {
    node.prev = tail
    node.next = null
    tail.next = node
    tail = node
    return node
  }

  let i = 0

  while (i < text.length) {
    const char = text[i]

    if (char === '\\') {
      const next = text[i + 1]
      if (next === '\n') {
        append({ type: 'linebreak' })
        i += 2
        continue
      }
      if (next && ESCAPABLE.test(next)) {
        append({ type: 'text', literal: next })
        i += 2
        continue
      }
      append({ type: 'text', literal: '\\' })
      i++
      continue
    }

    if (char === '`') {
      const result = readCodeSpan(text, i, scan)
      if (result.literal !== undefined) {
        append({ type: 'code', literal: result.literal })
        i = result.next
        continue
      }
      // An unmatched run is literal as a whole. Re-trying from its second
      // backtick both misreads ``` ``foo` ``` and rescans the paragraph once
      // per backtick.
      append({ type: 'text', literal: text.slice(i, result.next) })
      i = result.next
      continue
    }

    if (char === '<') {
      const result = readAutolink(text, i, context)
      if (result) {
        append(result.node)
        i = result.next
        continue
      }
      // Anything else angle-bracketed is text. This is the deliberate
      // divergence from CommonMark: raw HTML is shown, never executed.
      append({ type: 'text', literal: '<' })
      i++
      continue
    }

    if (char === '\n') {
      // Two trailing spaces before a newline is a hard break.
      const hard = /[ ]{2,}$/.test(sliceTextBefore(tail))
      if (hard) trimTrailingSpaces(tail)
      append({ type: hard ? 'linebreak' : 'softbreak' })
      i++
      continue
    }

    if (char === '!' && text[i + 1] === '[') {
      const node = append({ type: 'text', literal: '![' })
      brackets.push({ node, image: true, index: delimiters.length, position: i })
      i += 2
      continue
    }

    if (char === '[') {
      const node = append({ type: 'text', literal: '[' })
      brackets.push({ node, image: false, index: delimiters.length, position: i })
      i++
      continue
    }

    if (char === ']') {
      const result = closeBracket(text, i, brackets, delimiters, context, scan)
      if (result) {
        tail = result.tail
        i = result.next
        continue
      }
      append({ type: 'text', literal: ']' })
      i++
      continue
    }

    if (char === '*' || char === '_' || char === '~') {
      const run = readDelimiterRun(text, i, char)
      const node = append({ type: 'text', literal: char.repeat(run.length) })

      delimiters.push({
        node,
        char,
        numDelims: run.length,
        origDelims: run.length,
        canOpen: run.canOpen,
        canClose: run.canClose,
        active: true
      })

      i += run.length
      continue
    }

    if (char === '&') {
      ENTITY.lastIndex = i
      const entity = ENTITY.exec(text)
      if (entity) {
        append({ type: 'text', literal: decodeEntities(entity[0]) })
        i += entity[0].length
        continue
      }
      append({ type: 'text', literal: '&' })
      i++
      continue
    }

    // Plain text up to the next character that could mean something.
    const nextSpecial = findNextSpecial(text, i + 1)
    append({ type: 'text', literal: text.slice(i, nextSpecial) })
    i = nextSpecial
  }

  processEmphasis(delimiters, null)

  return head
}

/** Sticky, so it matches at an offset instead of on a copy of the rest. */
const ENTITY = /&(#[xX][0-9a-fA-F]+|#[0-9]+|[a-zA-Z][a-zA-Z0-9]{1,31});/y
const AUTOLINK_URI = /<([a-zA-Z][a-zA-Z0-9+.-]{1,31}:[^<>\x00-\x20]*)>/y
const AUTOLINK_EMAIL = /<([a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*)>/y
const LINK_LABEL = /\[((?:[^\][\\]|\\.)*)\]/y

function findNextSpecial(text, from) {
  for (let i = from; i < text.length; i++) {
    const c = text[i]
    if (c === '\\' || c === '`' || c === '<' || c === '\n' || c === '[' ||
        c === ']' || c === '*' || c === '_' || c === '~' || c === '&' || c === '!') {
      return i
    }
  }
  return text.length
}

function sliceTextBefore(node) {
  return node && node.type === 'text' ? node.literal : ''
}

function trimTrailingSpaces(node) {
  if (node && node.type === 'text') node.literal = node.literal.replace(/ +$/, '')
}

/**
 * Read a code span.
 *
 * The closing run must be exactly as long as the opening one, which is what
 * lets `` `a ` b` `` hold a backtick.
 *
 * Finding that closer by searching the rest of the text from every opener is
 * quadratic — runs of one, two, three… backticks each search to the end. So
 * every run in the text is indexed once by length, and each opener looks up
 * the first run of its length after it.
 *
 * @returns {{ literal?: string, next: number }} `literal` is absent when the
 *   run has no closer; `next` is then the end of the opening run.
 */
function readCodeSpan(text, start, scan) {
  let end = start
  while (text[end] === '`') end++
  const length = end - start

  if (!scan.backtickRuns) scan.backtickRuns = indexBacktickRuns(text)

  const runs = scan.backtickRuns.get(length)
  let closeAt = -1

  if (runs) {
    // Openers are visited left to right, so a cursor per length only moves
    // forward and the lookups cost O(runs) in total.
    while (runs.cursor < runs.starts.length && runs.starts[runs.cursor] < end) runs.cursor++
    if (runs.cursor < runs.starts.length) closeAt = runs.starts[runs.cursor]
  }

  if (closeAt === -1) return { next: end }

  let literal = text.slice(end, closeAt).replace(/\n/g, ' ')

  // One space is stripped from each end when both are present, so `` ` `` can
  // be written as `` ` ``.
  if (literal.length > 2 && literal.startsWith(' ') && literal.endsWith(' ') && literal.trim() !== '') {
    literal = literal.slice(1, -1)
  }

  return { literal, next: closeAt + length }
}

/** Every maximal backtick run, grouped by length, in source order. */
function indexBacktickRuns(text) {
  const runs = new Map()
  let i = text.indexOf('`')

  while (i !== -1 && i < text.length) {
    let end = i
    while (text[end] === '`') end++

    const length = end - i
    if (!runs.has(length)) runs.set(length, { starts: [], cursor: 0 })
    runs.get(length).starts.push(i)

    i = text.indexOf('`', end)
  }

  return runs
}

/** Read `<https://…>` or `<user@host>`. */
function readAutolink(text, start, context) {
  AUTOLINK_URI.lastIndex = start
  const uri = AUTOLINK_URI.exec(text)
  if (uri) {
    const dest = decodeEntities(uri[1])
    if (!isSafeUrl(dest, context.schemes)) {
      return { node: { type: 'text', literal: uri[0] }, next: start + uri[0].length }
    }
    return {
      node: { type: 'link', dest, title: null, children: textNode(uri[1]) },
      next: start + uri[0].length
    }
  }

  AUTOLINK_EMAIL.lastIndex = start
  const email = AUTOLINK_EMAIL.exec(text)
  if (email) {
    return {
      node: { type: 'link', dest: `mailto:${email[1]}`, title: null, children: textNode(email[1]) },
      next: start + email[0].length
    }
  }

  return null
}

function textNode(literal) {
  const head = { type: 'root', next: null, prev: null }
  const node = { type: 'text', literal, prev: head, next: null }
  head.next = node
  return head
}

/**
 * Try to close a link or image at `]`.
 *
 * Returns null when there is no matching opener or no destination follows, in
 * which case the `]` is literal text.
 *
 * Only the top of the bracket stack is considered, as in the CommonMark
 * reference algorithm: an inactive or failed opener is removed rather than
 * skipped, so each `]` costs O(1) instead of a walk down the stack.
 */
function closeBracket(text, index, brackets, delimiters, context, scan) {
  const opener = brackets[brackets.length - 1]
  if (!opener) return null

  const removeOpener = () => {
    brackets.pop()
    if (brackets.floor > brackets.length) brackets.floor = brackets.length
  }

  // Below the floor: a link has closed since this opener, and links do not nest.
  if (brackets.length - 1 < brackets.floor) {
    removeOpener()
    return null
  }

  let dest = null
  let title = null
  let next = index + 1

  const inline = text[index + 1] === '(' ? readInlineDestination(text, index + 1, scan) : null
  if (inline) {
    dest = inline.dest
    title = inline.title
    next = inline.end
  } else {
    // Reference link: [text][label], [text][] or [text].
    LINK_LABEL.lastIndex = index + 1
    const labelMatch = LINK_LABEL.exec(text)
    const innerStart = opener.position + (opener.image ? 2 : 1)
    const rawLabel = labelMatch && labelMatch[1] ? labelMatch[1] : null

    // A label over the spec's limit cannot name a definition, and slicing the
    // text between every `]` and its opener is quadratic for `[[[…]]]`.
    const label = rawLabel !== null
      ? (rawLabel.length <= MAX_LABEL_LENGTH ? normalizeLabel(rawLabel) : null)
      : (index - innerStart <= MAX_LABEL_LENGTH ? normalizeLabel(text.slice(innerStart, index)) : null)
    const ref = label === null ? undefined : context.refs[label]

    if (ref) {
      dest = ref.dest
      title = ref.title
      next = labelMatch ? index + 1 + labelMatch[0].length : index + 1
    }
  }

  if (dest === null) {
    removeOpener()
    return null
  }

  const decoded = decodeEntities(dest)
  if (!isSafeUrl(decoded, context.schemes)) {
    // The link text still renders; only the destination is dropped.
    removeOpener()
    return null
  }

  // Everything after the opening bracket becomes the link's children.
  const children = { type: 'root', next: opener.node.next, prev: null }
  if (children.next) children.next.prev = children

  // Delimiters inside the link resolve before the link is wrapped, so
  // `[*a*](x)` emphasises within the anchor.
  processEmphasis(delimiters, opener.index)

  const node = {
    type: opener.image ? 'image' : 'link',
    dest: decoded,
    title,
    children
  }

  // Replace the opener's text node and everything after it with the new node.
  const before = opener.node.prev
  before.next = node
  node.prev = before
  node.next = null

  brackets.pop()

  // A link cannot nest inside a link, so any opener still on the stack is spent.
  if (!opener.image) brackets.floor = brackets.length
  else if (brackets.floor > brackets.length) brackets.floor = brackets.length

  delimiters.length = opener.index

  return { tail: node, next }
}

const LINK_WHITESPACE = /[ \t\n]/

/**
 * Read `(dest "title")` starting at the `(` at `start`.
 *
 * Works at offsets into the paragraph rather than on `text.slice(...)`; the
 * copy alone made every `](` cost the length of the rest of the text. Two
 * scans could still run to the end of the text from every opener, and both
 * are bounded:
 *
 * - an unbracketed destination stops after MAX_LINK_PAREN_DEPTH nested `(`;
 * - a title looking for its closing quote or paren records, on failure, that
 *   no such closer exists from that point on, so later titles fail at once.
 *   That memo is sound because a later scan covers a subset of the text the
 *   failed one already searched, starting at the same escape alignment.
 *
 * @returns {{ dest: string, title: string|null, end: number }|null} `end` is
 *   the index after the closing `)`.
 */
function readInlineDestination(text, start, scan) {
  let i = start + 1
  while (i < text.length && LINK_WHITESPACE.test(text[i])) i++

  let dest = ''

  if (text[i] === '<') {
    // A bracketed destination may not contain a line ending or an unescaped
    // `<` (CommonMark 6.3), which also stops it scanning to the end of the text.
    let j = i + 1
    while (j < text.length) {
      const c = text[j]
      if (c === '\\' && j + 1 < text.length) { j += 2; continue }
      if (c === '>' || c === '<' || c === '\n') break
      j++
    }
    if (text[j] !== '>') return null
    dest = unescape(text.slice(i + 1, j))
    i = j + 1
  } else {
    let depth = 0
    const startDest = i
    while (i < text.length) {
      const c = text[i]
      if (c === '\\' && text[i + 1]) { i += 2; continue }
      if (c === '(') {
        depth++
        if (depth > MAX_LINK_PAREN_DEPTH) return null
      } else if (c === ')') { if (depth === 0) break; depth-- }
      else if (LINK_WHITESPACE.test(c)) break
      i++
    }
    if (depth !== 0) return null
    // Only punctuation is escapable, so the backslash in a Windows-style path
    // stays put rather than silently vanishing.
    dest = unescape(text.slice(startDest, i))
  }

  while (i < text.length && LINK_WHITESPACE.test(text[i])) i++

  let title = null
  const quote = text[i]
  if (quote === '"' || quote === "'" || quote === '(') {
    const closer = quote === '(' ? ')' : quote
    const from = i + 1
    let j = from

    if (from >= (scan.noCloser[closer] ?? Infinity)) return null

    while (j < text.length && text[j] !== closer) {
      j += text[j] === '\\' && j + 1 < text.length ? 2 : 1
    }

    if (j >= text.length) {
      scan.noCloser[closer] = Math.min(scan.noCloser[closer] ?? Infinity, from)
      return null
    }

    title = unescape(text.slice(from, j))
    i = j + 1
  }

  while (i < text.length && LINK_WHITESPACE.test(text[i])) i++

  if (text[i] !== ')') return null

  return { dest, title, end: i + 1 }
}

/**
 * Measure a run of `*`, `_` or `~` and decide whether it can open or close.
 *
 * The flanking rules are what make `a * b` literal and `*a*` emphasis. `_` is
 * stricter than `*` so that `snake_case_words` survives intact — that single
 * difference is most of why the rules look fussy.
 */
function readDelimiterRun(text, start, char) {
  let length = 0
  while (text[start + length] === char) length++

  const before = start === 0 ? '\n' : text[start - 1]
  const after = start + length >= text.length ? '\n' : text[start + length]

  const beforeWhitespace = /\s/.test(before)
  const afterWhitespace = /\s/.test(after)
  const beforePunctuation = PUNCTUATION.test(before)
  const afterPunctuation = PUNCTUATION.test(after)

  const leftFlanking = !afterWhitespace && (!afterPunctuation || beforeWhitespace || beforePunctuation)
  const rightFlanking = !beforeWhitespace && (!beforePunctuation || afterWhitespace || afterPunctuation)

  if (char === '_') {
    return {
      length,
      canOpen: leftFlanking && (!rightFlanking || beforePunctuation),
      canClose: rightFlanking && (!leftFlanking || afterPunctuation)
    }
  }

  return { length, canOpen: leftFlanking, canClose: rightFlanking }
}

/**
 * Pair up emphasis delimiters.
 *
 * CommonMark's algorithm, including the "rule of three": when a delimiter can
 * both open and close, a pairing whose combined length is a multiple of three
 * is rejected. That rule exists so `*foo**bar**baz*` nests the way a reader
 * expects rather than the way a naive scan would pair it.
 */
function processEmphasis(delimiters, stackBottom) {
  const bottom = stackBottom === null ? 0 : stackBottom
  const openersBottom = { '*': [bottom, bottom, bottom], _: [bottom, bottom, bottom], '~': [bottom, bottom, bottom] }

  // The reference implementation unlinks spent delimiters from a linked list
  // so no search walks over them twice. With an array the same effect comes
  // from jump pointers over inactive entries, compressed as they are followed
  // (a delimiter never becomes active again, so a pointer never goes stale).
  // Without this, `'_a*'.repeat(n) + '*b_'.repeat(n)` walked back over every
  // spent delimiter for every closer: nine seconds at 200 kB.
  const jump = []
  const prevLive = (from) => {
    let j = from
    const path = []
    while (j >= bottom && !(delimiters[j] && delimiters[j].active)) {
      path.push(j)
      j = jump[j] !== undefined ? jump[j] : j - 1
    }
    for (const k of path) jump[k] = j
    return j
  }

  let closerIdx = bottom

  while (closerIdx < delimiters.length) {
    const closer = delimiters[closerIdx]

    if (!closer || !closer.active || !closer.canClose || closer.numDelims === 0) {
      closerIdx++
      continue
    }

    const lowerBound = openersBottom[closer.char][closer.origDelims % 3]
    let openerIdx = -1

    for (let i = prevLive(closerIdx - 1); i >= lowerBound && i >= bottom; i = prevLive(i - 1)) {
      const candidate = delimiters[i]
      if (!candidate || !candidate.active || candidate.char !== closer.char) continue
      if (!candidate.canOpen || candidate.numDelims === 0) continue

      const oddMatch =
        (closer.canOpen || candidate.canClose) &&
        closer.origDelims % 3 !== 0 &&
        (candidate.origDelims + closer.origDelims) % 3 === 0

      if (oddMatch) continue

      openerIdx = i
      break
    }

    if (openerIdx === -1) {
      openersBottom[closer.char][closer.origDelims % 3] = Math.max(bottom, closerIdx - 1)
      if (!closer.canOpen) closer.active = false
      closerIdx++
      continue
    }

    const opener = delimiters[openerIdx]

    // Strikethrough only exists as a pair; a single `~` stays literal.
    if (closer.char === '~' && (opener.numDelims < 2 || closer.numDelims < 2)) {
      closerIdx++
      continue
    }

    const useDelims = closer.char === '~' ? 2 : (opener.numDelims >= 2 && closer.numDelims >= 2 ? 2 : 1)
    const tag = closer.char === '~' ? 'del' : (useDelims === 2 ? 'strong' : 'em')

    opener.numDelims -= useDelims
    closer.numDelims -= useDelims
    opener.node.literal = opener.node.literal.slice(0, opener.numDelims)
    closer.node.literal = closer.node.literal.slice(0, closer.numDelims)

    // Wrap everything between the two delimiter nodes.
    const children = { type: 'root', next: null, prev: null }
    let cursor = opener.node.next

    if (cursor === closer.node) {
      children.next = null
    } else {
      children.next = cursor
      cursor.prev = children
      let last = cursor
      while (last.next && last.next !== closer.node) last = last.next
      last.next = null
    }

    const wrapper = { type: tag, children, prev: opener.node, next: closer.node }
    opener.node.next = wrapper
    closer.node.prev = wrapper

    // Delimiters strictly between the pair can never match anything now.
    for (let i = prevLive(closerIdx - 1); i > openerIdx; i = prevLive(i - 1)) {
      delimiters[i].active = false
    }

    if (opener.numDelims === 0) opener.active = false
    if (closer.numDelims === 0) { closer.active = false; closerIdx++ }
  }
}

/* ------------------------------------------------------------------ *
 * Node rendering
 * ------------------------------------------------------------------ */

function renderNodes(head, context, depth = 0) {
  let out = ''
  let node = head.next

  while (node) {
    out += renderNode(node, context, depth)
    node = node.next
  }

  return out
}

/**
 * Render one inline node.
 *
 * `****…a…****` nests one `<strong>` per pair of asterisks, and rendering
 * recurses once per level; past MAX_INLINE_DEPTH the rest is flattened to
 * text, which plainText does without recursion.
 */
function renderNode(node, context, depth = 0) {
  if (node.children && node.type !== 'image' && depth >= MAX_INLINE_DEPTH) {
    return escapeHtml(plainText(node.children))
  }

  switch (node.type) {
    case 'text':
      return escapeHtml(node.literal)

    case 'code':
      return `<code>${escapeHtml(node.literal)}</code>`

    case 'softbreak':
      return '\n'

    case 'linebreak':
      return '<br />\n'

    case 'em':
      return `<em>${renderNodes(node.children, context, depth + 1)}</em>`

    case 'strong':
      return `<strong>${renderNodes(node.children, context, depth + 1)}</strong>`

    case 'del':
      return `<del>${renderNodes(node.children, context, depth + 1)}</del>`

    case 'link': {
      const title = node.title ? ` title="${escapeHtml(node.title)}"` : ''
      return `<a href="${escapeHtml(encodeDestination(node.dest))}"${title}>${renderNodes(node.children, context, depth + 1)}</a>`
    }

    case 'image': {
      const title = node.title ? ` title="${escapeHtml(node.title)}"` : ''
      const alt = plainText(node.children)
      return `<img src="${escapeHtml(encodeDestination(node.dest))}" alt="${escapeHtml(alt)}"${title} />`
    }

    default:
      return ''
  }
}

/**
 * Percent-encode the parts of a URL that would otherwise break out of the
 * attribute, change the URL's meaning, or fail to survive transport.
 *
 * Existing `%XX` sequences are left alone so an already-encoded URL is not
 * double-encoded into a different one.
 */
function encodeDestination(dest) {
  return dest.replace(/%[0-9a-fA-F]{2}|[^\x21-\x7e]|[ "<>`{}\\^|[\]]/g, (chunk) => {
    if (/^%[0-9a-fA-F]{2}$/.test(chunk)) return chunk

    let out = ''
    for (const byte of new TextEncoder().encode(chunk)) {
      out += '%' + byte.toString(16).toUpperCase().padStart(2, '0')
    }
    return out
  })
}

/**
 * Flatten a node list to its text, for image alt attributes and for inline
 * nesting past the render limit. Iterative, with an explicit stack of where to
 * resume, so input nesting cannot reach the call stack.
 */
function plainText(head) {
  let out = ''
  const resume = []
  let node = head.next

  while (node || resume.length) {
    if (!node) { node = resume.pop(); continue }

    if (node.type === 'text' || node.type === 'code') out += node.literal
    else if (node.type === 'softbreak' || node.type === 'linebreak') out += ' '
    else if (node.children) {
      resume.push(node.next)
      node = node.children.next
      continue
    }
    node = node.next
  }

  return out
}

/** Remove inline markers, for heading slugs. */
export function stripInlineMarkup(text) {
  return text
    .replace(/`([^`]*)`/g, '$1')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/!?\[([^\]]*)\]\[[^\]]*\]/g, '$1')
    .replace(/[*_~]+/g, '')
    .replace(/\\(.)/g, '$1')
    .trim()
}

/**
 * Turn a title into a URL slug.
 *
 * @param {string} text
 * @returns {string}
 */
export function defaultSlugify(text) {
  return String(text)
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
}
