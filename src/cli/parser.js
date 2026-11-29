/**
 * Argument parsing for the `basicben` CLI, on top of `util.parseArgs`.
 *
 * Parsing happens in two passes. The first finds the command (the first
 * positional). The dispatcher then loads that command's module and parses
 * again with the options the module declares in its `meta.options`, so
 * `--port 3000` gives `port: '3000'` for a command that declares `port` as a
 * string.
 *
 * Parsing is not strict: a flag no command declares is still accepted, as a
 * boolean (`--verbose`) or, written with `=`, as a string (`--grep=login`).
 * An undeclared flag never consumes the next argument — `--name value` is the
 * flag `name: true` plus the positional `value`.
 */

import { parseArgs as nodeParseArgs } from 'node:util'

/**
 * One option a command accepts. `type`, `short`, `multiple` and `default` are
 * passed to `util.parseArgs`; `description` and `value` (the placeholder shown
 * in help, e.g. `'<port>'`) are for `basicben help <command>` only.
 *
 * @typedef {Object} CommandOption
 * @property {'string'|'boolean'} type
 * @property {string} [short]
 * @property {boolean} [multiple]
 * @property {string|boolean|string[]|boolean[]} [default]
 * @property {string} [description]
 * @property {string} [value]
 */

/**
 * What a command module exports as `meta`, next to its `run(args, flags)`.
 *
 * @typedef {Object} CommandMeta
 * @property {string} description
 * @property {string} usage
 * @property {string} [example]
 * @property {Object<string, CommandOption>} [options]
 * @property {string} [passthrough] - help text for flags the command forwards
 */

/** Options every command understands. */
export const GLOBAL_OPTIONS = {
  help: { type: 'boolean', short: 'h', description: 'Show help' },
  version: { type: 'boolean', short: 'v', description: 'Show version' }
}

/**
 * Parse CLI arguments.
 *
 * @param {string[]} argv - arguments after the script name
 * @param {Object<string, CommandOption>} [options] - the command's declared options
 * @returns {{ command: string|null, args: string[], flags: Object<string, string|boolean|Array<string|boolean>> }}
 */
export function parseArgs(argv, options = {}) {
  const config = {}
  for (const [name, option] of Object.entries({ ...GLOBAL_OPTIONS, ...options })) {
    const { type, short, multiple, default: fallback } = option
    config[name] = {
      type,
      ...(short && { short }),
      ...(multiple && { multiple }),
      ...(fallback !== undefined && { default: fallback })
    }
  }

  const { values, positionals } = nodeParseArgs({
    args: argv,
    options: config,
    strict: false,
    allowPositionals: true
  })

  const [command = null, ...args] = positionals
  return { command, args, flags: { ...values } }
}

/**
 * The flag as help shows it: `--port <port>`, `--watch, -w`.
 *
 * @param {string} name
 * @param {CommandOption} option
 * @returns {string}
 */
export function formatOption(name, option) {
  let flag = `--${name}`
  if (option.type === 'string') flag += ` ${option.value || '<value>'}`
  if (option.short) flag += `, -${option.short}`
  return flag
}
