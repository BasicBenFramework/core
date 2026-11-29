/**
 * Color helpers for CLI output, built on `util.styleText`.
 *
 * `styleText` checks the stream it is told about (stdout here) and leaves the
 * text plain when that stream is not a TTY, or when NO_COLOR, NODE_DISABLE_COLORS
 * or FORCE_COLOR say so — the same rules Node's own output follows.
 */

import { styleText } from 'node:util'

/** @param {Parameters<typeof styleText>[0]} format */
const style = (format) => (/** @type {unknown} */ str) =>
  styleText(format, String(str), { stream: process.stdout })

export const bold = style('bold')
export const dim = style('dim')
export const italic = style('italic')
export const underline = style('underline')

export const red = style('red')
export const green = style('green')
export const yellow = style('yellow')
export const blue = style('blue')
export const magenta = style('magenta')
export const cyan = style('cyan')
export const white = style('white')
export const gray = style('gray')

// Semantic aliases
export const success = green
export const error = red
export const warn = yellow
export const info = cyan
export const muted = gray
