/**
 * Markdown block parsing and rendering: the first of the parser's two passes.
 *
 * Block structure is determined by line prefixes and can be found without
 * looking at inline content. Each block's text is then handed to the inline
 * pass (`markdown-inlines.js`). See `markdown.js` for the design notes.
 */

import { escapeHtml } from './escape.js'
import { renderInlines, stripInlineMarkup, normalizeLabel, unescape, MAX_LABEL_LENGTH } from './markdown-inlines.js'


const ATX = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/
const THEMATIC = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/
const FENCE = /^( {0,3})(`{3,}|~{3,})[ \t]*(.*)$/
const BULLET = /^( {0,3})([-+*])([ \t]+|$)/
const ORDERED = /^( {0,3})(\d{1,9})([.)])([ \t]+|$)/
const BLOCKQUOTE = /^ {0,3}>[ ]?/
const SETEXT = /^ {0,3}(=+|-+)[ \t]*$/
const TABLE_DELIM = /^[ \t]*\|?[ \t]*:?-+:?[ \t]*(\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/


/*
 * Resource bounds.
 *
 * Markdown arrives from users, so every scan here has to be bounded by the
 * input, not by the input squared, and no recursion may follow the input's
 * nesting unchecked. Before these, `'[a]('.repeat(40000)` took three and a half
 * seconds and `'>'.repeat(20000)` overflowed the stack — either one a way to
 * stall or crash a render endpoint with a single request.
 *
 * The limits sit far beyond anything a document written by a person contains,
 * and past them the construct degrades to text rather than failing.
 */

/** Deepest blockquote/list nesting parsed as structure; deeper is text. */
const MAX_BLOCK_DEPTH = 100

/**
 * Lines one reference definition may span. The spec sets none, but a label,
 * destination and title that need more than this are not a definition anyone
 * wrote, and without a bound every line re-joins the rest of its paragraph.
 */
const MAX_DEFINITION_LINES = 64

/** Normalize line endings and expand tabs to four-column stops. */
export function preprocess(source) {
  return source
    .replace(/\r\n?/g, '\n')
    .replace(/\0/g, '�')
    .split('\n')
    .map(expandTabs)
}

function expandTabs(line) {
  if (!line.includes('\t')) return line

  let out = ''
  for (const char of line) {
    if (char === '\t') {
      out += ' '.repeat(4 - (out.length % 4))
    } else {
      out += char
    }
  }
  return out
}

/**
 * Pull `[label]: dest "title"` definitions out before block parsing.
 *
 * They can appear anywhere and are not themselves rendered, so lifting them
 * first keeps the block parser from having to consider them at every level.
 *
 * A definition may wrap across lines — the destination on the line below the
 * label, the title below that, and the title itself spanning several — so this
 * works on a joined region rather than line by line. It cannot span a *blank*
 * line, which is what bounds the region.
 */
export function extractReferenceDefinitions(lines, refs) {
  const kept = []
  let i = 0
  let fenceMarker = null

  while (i < lines.length) {
    const line = lines[i]

    // A definition-shaped line inside a code fence is code.
    const fence = FENCE.exec(line)
    if (fence) {
      if (fenceMarker && line.trim().startsWith(fenceMarker)) fenceMarker = null
      else if (!fenceMarker) fenceMarker = fence[2][0].repeat(3)
      kept.push(line)
      i++
      continue
    }

    if (fenceMarker || /^ {4}/.test(line)) {
      kept.push(line)
      i++
      continue
    }

    const definition = readDefinition(lines, i)
    if (!definition) {
      kept.push(line)
      i++
      continue
    }

    // First definition of a label wins; later ones are ignored, not overridden.
    if (!(definition.label in refs)) {
      refs[definition.label] = { dest: definition.dest, title: definition.title }
    }

    i = definition.next
  }

  return kept
}

/**
 * Read one link reference definition starting at `start`, or null.
 *
 * @returns {{label: string, dest: string, title: string|null, next: number}|null}
 */
function readDefinition(lines, start) {
  // Most lines cannot begin a definition, and rejecting them before joining
  // the region below is what keeps this linear: the join used to happen for
  // every line, re-reading the rest of its paragraph each time.
  if (!/^ {0,3}\[/.test(lines[start])) return null

  let end = start
  const limit = Math.min(lines.length, start + MAX_DEFINITION_LINES)
  while (end < limit && lines[end].trim() !== '') end++
  if (end === start) return null

  const text = lines.slice(start, end).join('\n')

  const label = /^ {0,3}\[((?:[^\][\\]|\\.)+)\]:/.exec(text)
  if (!label || label[1].trim() === '' || label[1].length > MAX_LABEL_LENGTH) return null

  let pos = label[0].length

  // Whitespace before the destination may include one line ending, no more.
  const gap = /^[ \t]*\n?[ \t]*/.exec(text.slice(pos))[0]
  pos += gap.length

  let dest
  if (text[pos] === '<') {
    const close = text.indexOf('>', pos)
    if (close === -1 || text.slice(pos, close).includes('\n')) return null
    dest = text.slice(pos + 1, close)
    pos = close + 1
  } else {
    const run = /^[^\s]+/.exec(text.slice(pos))
    if (!run) return null
    dest = run[0]
    pos += run[0].length
  }

  const afterDest = pos

  // A title must be separated from the destination by whitespace, and nothing
  // but whitespace may follow it on its line — otherwise the whole construct is
  // not a definition at all and stays an ordinary paragraph.
  let title = null
  const titleGap = /^[ \t]*\n?[ \t]*/.exec(text.slice(pos))[0]
  const titleStart = pos + titleGap.length

  if (titleGap.length > 0 && titleStart < text.length) {
    const quoted = /^(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|\(((?:[^()\\]|\\.)*)\))/.exec(text.slice(titleStart))

    if (quoted && /^[ \t]*(\n|$)/.test(text.slice(titleStart + quoted[0].length))) {
      title = quoted[1] ?? quoted[2] ?? quoted[3]
      pos = titleStart + quoted[0].length
    }
  }

  if (title === null) {
    if (!/^[ \t]*(\n|$)/.test(text.slice(afterDest))) return null
    pos = afterDest
  }

  pos += /^[ \t]*/.exec(text.slice(pos))[0].length

  return {
    label: normalizeLabel(label[1]),
    dest: unescape(dest),
    title: title === null ? null : unescape(title),
    next: start + text.slice(0, pos).split('\n').length
  }
}

/**
 * Parse a run of lines into block nodes.
 *
 * Recursive rather than the incremental container-stack approach the reference
 * implementation uses: a blockquote or list item hands its inner lines back to
 * this function, which keeps nesting straightforward at the cost of a little
 * re-scanning.
 */
export function parseBlocks(lines, depth = 0) {
  const blocks = []
  let i = 0

  while (i < lines.length) {
    if (lines[i].trim() === '') { i++; continue }

    const from = i
    const result = parseOneBlock(lines, i, depth)

    // Every block records the lines it consumed. List looseness turns on
    // whether a blank line falls between two blocks, and that question cannot
    // be answered from indentation alone.
    for (const block of result.blocks) {
      block.from = from
      block.to = result.next
      blocks.push(block)
    }

    // A block that consumes nothing would spin here forever.
    i = result.next > i ? result.next : i + 1
  }

  return blocks
}

/**
 * Identify and read whichever block starts at `start`.
 *
 * `depth` is how many containers (blockquotes, list items) enclose these
 * lines. Past MAX_BLOCK_DEPTH a container marker is read as paragraph text:
 * each level is a recursive call, and following the input's nesting without a
 * bound is a stack overflow on demand.
 */
function parseOneBlock(lines, start, depth = 0) {
  const line = lines[start]
  const nestable = depth < MAX_BLOCK_DEPTH

  if (THEMATIC.test(line)) {
    return { blocks: [{ type: 'hr' }], next: start + 1 }
  }

  const atx = ATX.exec(line)
  if (atx) {
    return {
      blocks: [{ type: 'heading', level: atx[1].length, content: (atx[2] || '').trim() }],
      next: start + 1
    }
  }

  const fence = FENCE.exec(line)
  if (fence) {
    const result = readFencedCode(lines, start, fence)
    return { blocks: [result.block], next: result.next }
  }

  if (nestable && BLOCKQUOTE.test(line)) {
    const result = readBlockquote(lines, start, depth)
    return { blocks: [result.block], next: result.next }
  }

  if (nestable && (BULLET.test(line) || ORDERED.test(line))) {
    const result = readList(lines, start, depth)
    return { blocks: [result.block], next: result.next }
  }

  // Four spaces of indent is code, but only where a paragraph is not already
  // running — inside one it is a continuation line.
  if (/^ {4}/.test(line)) {
    const result = readIndentedCode(lines, start)
    return { blocks: [result.block], next: result.next }
  }

  if (start + 1 < lines.length && isTableStart(lines, start)) {
    const result = readTable(lines, start)
    return { blocks: [result.block], next: result.next }
  }

  const result = readParagraph(lines, start)
  return { blocks: result.blocks, next: result.next }
}

function readFencedCode(lines, start, fence) {
  const indent = fence[1].length
  const marker = fence[2][0]
  const length = fence[2].length
  const info = unescape(fence[3].trim())

  const content = []
  let i = start + 1

  while (i < lines.length) {
    const closing = new RegExp(`^ {0,3}${marker === '`' ? '`' : '~'}{${length},}[ \\t]*$`)
    if (closing.test(lines[i])) {
      i++
      break
    }

    // The opening fence's indentation is removed from each line, up to its
    // width — deeper indentation is content.
    content.push(lines[i].slice(0, indent).trim() === '' ? lines[i].slice(indent) : lines[i])
    i++
  }

  return {
    block: { type: 'code', info, literal: content.join('\n') + (content.length ? '\n' : '') },
    next: i
  }
}

function readIndentedCode(lines, start) {
  const content = []
  let i = start
  let lastNonBlank = start

  while (i < lines.length) {
    if (lines[i].trim() === '') {
      content.push('')
      i++
      continue
    }

    if (!/^ {4}/.test(lines[i])) break

    content.push(lines[i].slice(4))
    i++
    lastNonBlank = i
  }

  // Trailing blank lines belong to whatever follows, not to the code block.
  const trimmed = content.slice(0, lastNonBlank - start)

  return {
    block: { type: 'code', info: '', literal: trimmed.join('\n') + (trimmed.length ? '\n' : '') },
    next: lastNonBlank
  }
}

function readBlockquote(lines, start, depth = 0) {
  const inner = []
  let i = start

  while (i < lines.length) {
    const line = lines[i]

    if (BLOCKQUOTE.test(line)) {
      inner.push(line.replace(BLOCKQUOTE, ''))
      i++
      continue
    }

    // Lazy continuation: a plain line under a quoted paragraph stays in the
    // quote. A blank line, or anything that starts a new block, ends it.
    if (line.trim() === '') break
    if (THEMATIC.test(line) || ATX.test(line) || FENCE.test(line)) break
    if (BULLET.test(line) || ORDERED.test(line)) break
    if (inner.length === 0 || inner[inner.length - 1].trim() === '') break

    inner.push(line)
    i++
  }

  return { block: { type: 'blockquote', children: parseBlocks(inner, depth + 1) }, next: i }
}
/**
 * Read a list and its items.
 *
 * Two things here are fiddly and both are load-bearing.
 *
 * **Content indent.** How far an item's content is indented decides which
 * following lines belong to it. Normally that is the marker plus the spaces
 * after it — but five or more spaces means the marker is followed by *one*
 * space and an indented code block, so `1.     x` is a list item containing
 * code rather than an item indented seven columns.
 *
 * **Tight versus loose.** A list with a blank line between two of its blocks
 * wraps each item's text in `<p>`; one without does not. Getting it wrong puts
 * a paragraph's margin around every bullet, and the failure is not local — a
 * blank line inside a deeply nested item must not make its ancestors loose.
 */
function readList(lines, start, depth = 0) {
  const ordered = !BULLET.test(lines[start])
  const first = ordered ? ORDERED.exec(lines[start]) : BULLET.exec(lines[start])
  const startNumber = ordered ? parseInt(first[2], 10) : null
  const markerChar = ordered ? first[3] : first[2]

  const items = []
  let loose = false
  let i = start
  let sawBlank = false

  while (i < lines.length) {
    const line = lines[i]

    if (line.trim() === '') {
      sawBlank = true
      i++
      continue
    }

    const bullet = BULLET.exec(line)
    const numbered = ORDERED.exec(line)

    // A different marker character starts a new list rather than continuing
    // this one, which is how two adjacent lists stay separate.
    const sameKind = ordered
      ? Boolean(numbered) && numbered[3] === markerChar
      : Boolean(bullet) && bullet[2] === markerChar

    // The item-collection loop below consumes every continuation line, so
    // anything reaching here that is not a new item ends the list.
    if (!sameKind) break

    if (items.length > 0 && sawBlank) loose = true
    sawBlank = false

    const contentIndent = measureContentIndent(line, bullet, numbered)

    const itemLines = [line.slice(Math.min(contentIndent, line.length))]
    i++

    // Collect continuation lines: anything indented to the item's content
    // column, plus blank lines, plus lazy paragraph continuations.
    let pendingBlanks = 0
    while (i < lines.length) {
      const next = lines[i]

      if (next.trim() === '') {
        pendingBlanks++
        i++
        continue
      }

      const nextIndent = next.length - next.trimStart().length

      if (nextIndent >= contentIndent) {
        // Blank lines are kept but do not themselves decide looseness: the
        // blank may belong to a nested list, and each level answers that
        // question for itself once its own blocks are known.
        for (let b = 0; b < pendingBlanks; b++) itemLines.push('')
        pendingBlanks = 0
        itemLines.push(next.slice(contentIndent))
        i++
        continue
      }

      // A blank line followed by an unindented line ends the item.
      if (pendingBlanks) break

      // Lazy continuation of the item's paragraph.
      if (BULLET.test(next) || ORDERED.test(next) || THEMATIC.test(next) ||
          ATX.test(next) || FENCE.test(next) || BLOCKQUOTE.test(next)) break

      itemLines.push(next)
      i++
    }

    if (pendingBlanks) sawBlank = true

    items.push({ lines: itemLines })
  }

  const parsed = items.map((item) => parseBlocks(item.lines, depth + 1))

  // A blank line inside an item makes the list loose — but only when it
  // separates two of *that item's own* blocks. A blank inside a nested list
  // belongs to that list's looseness, not to this one's.
  if (!loose) {
    loose = items.some((item, n) => separatesBlocks(item.lines, parsed[n]))
  }

  return {
    block: { type: 'list', ordered, start: startNumber, tight: !loose, items: parsed },
    next: i
  }
}

/**
 * Column at which a list item's content begins.
 *
 * Five or more spaces after the marker is not deep indentation — it is one
 * space plus an indented code block, and reading it the other way swallows the
 * code into the item's paragraph.
 */
function measureContentIndent(line, bullet, numbered) {
  const indent = (numbered || bullet)[1].length
  const markerEnd = numbered ? indent + numbered[2].length + 1 : indent + 1
  const spaces = (numbered ? numbered[4] : bullet[3]) || ''

  // An empty item — a marker alone on its line — puts content one column on.
  if (spaces.length === 0 || spaces.length > 4) return markerEnd + 1

  return markerEnd + spaces.length
}

/**
 * Whether a blank line falls between two of this item's own blocks.
 *
 * Asked of the parsed blocks rather than the raw indentation, because "is this
 * line a new block of mine or a continuation of something nested" is exactly
 * what the block parser already worked out.
 */
function separatesBlocks(lines, blocks) {
  for (let b = 1; b < blocks.length; b++) {
    // The line immediately above a block that is not the item's first. Looking
    // here rather than at the gap between ranges matters when the preceding
    // block is a nested list, which swallows the blank line into its own range
    // on the way out.
    const above = blocks[b].from - 1

    if (above >= 0 && lines[above] !== undefined && lines[above].trim() === '') return true
  }

  return false
}

function isTableStart(lines, i) {
  const header = lines[i]
  const delimiter = lines[i + 1]

  if (!header.includes('|')) return false
  if (!delimiter || !TABLE_DELIM.test(delimiter)) return false
  if (!delimiter.includes('-')) return false

  return splitTableRow(header).length === splitTableRow(delimiter).length
}

function readTable(lines, start) {
  const header = splitTableRow(lines[start])
  const align = splitTableRow(lines[start + 1]).map((cell) => {
    const left = cell.trim().startsWith(':')
    const right = cell.trim().endsWith(':')
    if (left && right) return 'center'
    if (right) return 'right'
    if (left) return 'left'
    return null
  })

  const rows = []
  let i = start + 2

  while (i < lines.length && lines[i].trim() !== '' && lines[i].includes('|')) {
    if (THEMATIC.test(lines[i])) break

    const cells = splitTableRow(lines[i])
    // Short rows are padded and long ones truncated, so the table stays
    // rectangular rather than producing ragged markup.
    while (cells.length < header.length) cells.push('')
    rows.push(cells.slice(0, header.length))
    i++
  }

  return { block: { type: 'table', header, align, rows }, next: i }
}

function splitTableRow(line) {
  let trimmed = line.trim()
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1)
  if (trimmed.endsWith('|') && !trimmed.endsWith('\\|')) trimmed = trimmed.slice(0, -1)

  const cells = []
  let current = ''

  for (let i = 0; i < trimmed.length; i++) {
    if (trimmed[i] === '\\' && trimmed[i + 1] === '|') {
      current += '|'
      i++
      continue
    }
    if (trimmed[i] === '|') {
      cells.push(current.trim())
      current = ''
      continue
    }
    current += trimmed[i]
  }

  cells.push(current.trim())
  return cells
}

/**
 * Whether a list marker on this line ends the paragraph above it.
 *
 * Not every marker does. An ordered list may only interrupt a paragraph when it
 * starts at 1, which is what stops
 *
 *     The number of windows in my house is
 *     14.  The number of doors is 6.
 *
 * from turning a sentence that wrapped onto the next line into a list starting
 * at fourteen. An empty item cannot interrupt either, so a line of just `-`
 * under a paragraph stays text.
 */
function interruptsParagraph(line) {
  const bullet = BULLET.exec(line)
  if (bullet) return line.slice(bullet[0].length).trim() !== ''

  const ordered = ORDERED.exec(line)
  if (!ordered) return false

  if (ordered[2] !== '1') return false

  return line.slice(ordered[0].length).trim() !== ''
}

function readParagraph(lines, start) {
  const content = []
  let i = start

  while (i < lines.length) {
    const line = lines[i]

    if (line.trim() === '') break

    // A setext underline turns the paragraph so far into a heading. This is
    // checked before the thematic-break test on purpose: a line of dashes is
    // both, and while a paragraph is open the heading reading wins. Testing
    // thematic first turns every `Title\n-----` into a paragraph and an <hr>.
    if (content.length > 0 && SETEXT.test(line)) {
      return {
        blocks: [{ type: 'heading', level: line.trim()[0] === '=' ? 1 : 2, content: content.join('\n').trim() }],
        next: i + 1
      }
    }

    // Only a line *after* the first can interrupt. The first reached here
    // because no other block claimed it — normally that means it is plain
    // text, and past the nesting limit it means a container marker that is
    // being read as text on purpose. Breaking on it dropped the line.
    if (content.length > 0) {
      if (THEMATIC.test(line) || ATX.test(line) || FENCE.test(line) || BLOCKQUOTE.test(line)) break
      if (interruptsParagraph(line)) break
      if (isTableStart(lines, i)) break
    }

    // Leading indentation is dropped but trailing spaces are kept: two of them
    // before a newline is the hard-break syntax, and trimming here would have
    // deleted the thing the inline parser is about to look for.
    content.push(line.trimStart())
    i++
  }

  if (content.length === 0) return { blocks: [], next: start + 1 }

  return { blocks: [{ type: 'paragraph', content: content.join('\n') }], next: i }
}

/* ------------------------------------------------------------------ *
 * Rendering
 * ------------------------------------------------------------------ */

export function renderBlocks(blocks, context) {
  return blocks.map((block) => renderBlock(block, context)).join('')
}

function renderBlock(block, context) {
  switch (block.type) {
    case 'paragraph':
      return `<p>${renderInlines(block.content, context)}</p>\n`

    case 'heading': {
      const inner = renderInlines(block.content, context)
      if (!context.headingIds) return `<h${block.level}>${inner}</h${block.level}>\n`

      const slug = uniqueId(context, context.slugify(stripInlineMarkup(block.content)))
      if (!slug) return `<h${block.level}>${inner}</h${block.level}>\n`

      const id = escapeHtml(context.idPrefix + slug)
      context.emittedIds.add(id)
      return `<h${block.level} id="${id}">${inner}</h${block.level}>\n`
    }

    case 'code': {
      // The info string is a class name, so only its first word is used and it
      // is escaped — it comes from the document like everything else.
      const language = block.info.split(/\s+/)[0]
      const attr = language ? ` class="language-${escapeHtml(language)}"` : ''
      return `<pre><code${attr}>${escapeHtml(block.literal)}</code></pre>\n`
    }

    case 'blockquote':
      return `<blockquote>\n${renderBlocks(block.children, context)}</blockquote>\n`

    case 'hr':
      return '<hr />\n'

    case 'list': {
      const tag = block.ordered ? 'ol' : 'ul'
      const startAttr = block.ordered && block.start !== 1 ? ` start="${block.start}"` : ''

      const items = block.items.map((item) => {
        if (block.tight) {
          // In a tight list a paragraph contributes its text without the
          // wrapping <p>; anything else renders normally. A paragraph with a
          // block after it still needs its line ending, or the text runs into
          // the opening tag of whatever follows.
          const inner = item.map((child, n) => {
            if (child.type !== 'paragraph') return renderBlock(child, context)

            const text = renderInlines(child.content, context)
            return n < item.length - 1 ? `${text}\n` : text
          }).join('')

          return `<li>${inner}</li>\n`
        }
        return `<li>\n${renderBlocks(item, context)}</li>\n`
      }).join('')

      return `<${tag}${startAttr}>\n${items}</${tag}>\n`
    }

    case 'table': {
      const head = block.header.map((cell, i) =>
        `<th${alignAttr(block.align[i])}>${renderInlines(cell, context)}</th>`
      ).join('')

      const body = block.rows.map((row) =>
        `<tr>${row.map((cell, i) => `<td${alignAttr(block.align[i])}>${renderInlines(cell, context)}</td>`).join('')}</tr>\n`
      ).join('')

      return `<table>\n<thead>\n<tr>${head}</tr>\n</thead>\n<tbody>\n${body}</tbody>\n</table>\n`
    }

    default:
      return ''
  }
}

function alignAttr(align) {
  return align ? ` align="${align}"` : ''
}

function uniqueId(context, base) {
  if (!base) return ''

  // Each base remembers the next suffix to try. Starting from -2 every time
  // made a document of N identical headings cost N² lookups — over a minute
  // for 50,000 `# a` lines.
  let n = context.idCounters.get(base) || 2
  let id = base
  while (context.usedIds.has(id)) id = `${base}-${n++}`
  context.idCounters.set(base, n)

  context.usedIds.add(id)
  return id
}
