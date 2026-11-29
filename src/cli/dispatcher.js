/**
 * Command dispatcher. Maps command names to their modules.
 *
 * Each command module exports `run(args, flags)` and `meta` (description,
 * usage and the options it accepts — see `CommandMeta` in parser.js). The
 * options live with the command, so help and parsing read the same list.
 */

import { bold, red, cyan, yellow, dim } from './colors.js'
import { parseArgs } from './parser.js'

/** Command name → module file in src/commands. */
export const commands = {
  // Development
  dev: 'dev.js',
  build: 'build.js',
  start: 'start.js',
  test: 'test.js',

  // Scaffolding
  'make:controller': 'make-controller.js',
  'make:model': 'make-model.js',
  'make:route': 'make-route.js',
  'make:migration': 'make-migration.js',
  'make:middleware': 'make-middleware.js',

  // Database
  migrate: 'migrate.js',
  'migrate:rollback': 'migrate-rollback.js',
  'migrate:fresh': 'migrate-fresh.js',
  'migrate:status': 'migrate-status.js',
  'migrate:unlock': 'migrate-unlock.js',
  'migrate:make': 'make-migration.js', // alias

  // Content
  'content:rerender': 'content-rerender.js',

  // Seeding
  seed: 'seed.js',
  'db:seed': 'seed.js', // alias
  'make:seed': 'make-seed.js',

  // Help
  help: 'help.js'
}

const COMMANDS_DIR = new URL('../commands/', import.meta.url)

/**
 * Load a command's module.
 *
 * Resolves to `null` when the command is unknown, or when its module file is
 * missing (a command listed before it was written). A module that exists but
 * fails to load — including one that imports a package that is not installed
 * — rejects with that error, so a real missing dependency is reported as one.
 *
 * @param {string} name
 * @param {Object<string, string>} [registry] - command name → file
 * @param {URL} [dir] - where the files live
 * @returns {Promise<{ run: Function, meta?: import('./parser.js').CommandMeta }|null>}
 */
export async function loadCommand(name, registry = commands, dir = COMMANDS_DIR) {
  const file = Object.hasOwn(registry, name) ? registry[name] : null
  if (!file) return null

  const url = new URL(file, dir).href
  try {
    return await import(url)
  } catch (err) {
    if (err?.code === 'ERR_MODULE_NOT_FOUND' && isMissing(err, url)) return null
    throw err
  }
}

/** Is `err` about `url` itself, rather than something `url` imports? */
function isMissing(err, url) {
  if (err.url) return err.url === url
  // Older error shapes carry only the message: "Cannot find module '<path>' imported from …"
  const path = decodeURIComponent(new URL(url).pathname)
  return typeof err.message === 'string' && err.message.includes(`'${path}'`)
}

/**
 * Run the CLI over raw arguments (process.argv.slice(2)).
 *
 * @param {string[]} argv
 */
export async function main(argv) {
  const first = parseArgs(argv)
  const module = first.command ? await loadCommand(first.command) : null
  const { command, args, flags } = module?.meta?.options
    ? parseArgs(argv, module.meta.options)
    : first
  return dispatch(command, args, flags, module)
}

/**
 * Dispatch a parsed command.
 *
 * @param {string|null} command
 * @param {string[]} args
 * @param {Object<string, any>} flags
 * @param {Object|null} [loaded] - the command's module, when already loaded
 */
export async function dispatch(command, args, flags, loaded = null) {
  // Version flag (check first)
  if (flags.version || flags.v) {
    const pkg = await import('../../package.json', { with: { type: 'json' } })
    console.log(pkg.default.version)
    return
  }

  // No command or help flag
  if (!command || flags.help || flags.h) {
    const helpModule = await loadCommand('help')
    return helpModule.run(command && command !== 'help' ? [command] : args, flags)
  }

  if (!Object.hasOwn(commands, command)) {
    console.error(`\n${red('Error:')} Unknown command ${bold(command)}`)
    console.error(`\nRun ${cyan('basicben help')} to see available commands.\n`)
    process.exit(1)
  }

  const module = loaded || await loadCommand(command)
  if (!module) {
    console.error(`\n${yellow('Not implemented:')} ${bold(command)}`)
    console.error(`${dim('This command is coming soon.')}\n`)
    process.exit(1)
  }

  await module.run(args, flags)
}
