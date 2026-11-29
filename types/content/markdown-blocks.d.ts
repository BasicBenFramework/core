/** Normalize line endings and expand tabs to four-column stops. */
export function preprocess(source: any): any;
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
export function extractReferenceDefinitions(lines: any, refs: any): any[];
/**
 * Parse a run of lines into block nodes.
 *
 * Recursive rather than the incremental container-stack approach the reference
 * implementation uses: a blockquote or list item hands its inner lines back to
 * this function, which keeps nesting straightforward at the cost of a little
 * re-scanning.
 */
export function parseBlocks(lines: any, depth?: number): any;
export function renderBlocks(blocks: any, context: any): any;
