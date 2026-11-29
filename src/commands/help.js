/**
 * Help command. Shows available commands and usage.
 */

import { bold, cyan, dim, yellow } from '../cli/colors.js'
import { loadCommand } from '../cli/dispatcher.js'
import { formatOption } from '../cli/parser.js'

/** @type {import('../cli/parser.js').CommandMeta} */
export const meta = {
  description: 'Show help for a command',
  usage: 'basicben help [command]'
}

export async function run(args, flags) {
  const specificCommand = args[0]

  if (specificCommand) {
    await showCommandHelp(specificCommand)
  } else {
    showGeneralHelp()
  }
}

function showGeneralHelp() {
  console.log(`
${bold('BasicBen')} — A full-stack framework for React

${bold('Usage:')}
  basicben <command> [options]

${bold('Development')}
  ${cyan('dev')}                Start Vite + Node dev server
  ${cyan('build')}              Build for production (--prerender: write each page's HTML)
  ${cyan('start')}              Start production server
  ${cyan('test')}               Run tests with node --test

${bold('Scaffolding')}
  ${cyan('make:controller')}    Generate a controller
  ${cyan('make:model')}         Generate a model
  ${cyan('make:route')}         Generate a route file
  ${cyan('make:migration')}     Generate a migration file
  ${cyan('make:middleware')}    Generate middleware
  ${cyan('make:seed')}          Generate a seed file

${bold('Database')}
  ${cyan('migrate')}            Run pending migrations
  ${cyan('migrate:rollback')}   Roll back last batch
  ${cyan('migrate:fresh')}      Drop all and re-run
  ${cyan('migrate:status')}     Show migration status
  ${cyan('migrate:unlock')}     Clear a crashed run's lock
  ${cyan('seed')}               Run database seeders

${bold('Content')}
  ${cyan('content:rerender')}   Rebuild rendered HTML from Markdown

${bold('Options')}
  ${cyan('--help, -h')}         Show help
  ${cyan('--version, -v')}      Show version

Run ${cyan('basicben help <command>')} for details on a specific command.
`)
}

async function showCommandHelp(command) {
  const meta = (await loadCommand(command))?.meta

  if (!meta) {
    console.log(`\n${yellow('Unknown command:')} ${command}`)
    console.log(`Run ${cyan('basicben help')} to see available commands.\n`)
    return
  }

  console.log(`
${bold('Command:')} ${cyan(command)}

${meta.description}

${bold('Usage:')}
  ${meta.usage}
`)

  // Add command-specific options if available
  const options = Object.entries(meta.options || {})
  if (options.length || meta.passthrough) {
    console.log(`${bold('Options:')}`)
    const flags = options.map(([name, option]) => formatOption(name, option))
    const width = Math.max(0, ...flags.map((flag) => flag.length))
    options.forEach(([, option], i) => {
      console.log(`  ${cyan(flags[i].padEnd(width))}  ${option.description || ''}`)
    })
    if (meta.passthrough) console.log(`  ${dim(meta.passthrough)}`)
    console.log()
  }

  // Add example if available
  if (meta.example) {
    console.log(`${bold('Example:')}`)
    console.log(`  ${dim('$')} ${meta.example}\n`)
  }
}
