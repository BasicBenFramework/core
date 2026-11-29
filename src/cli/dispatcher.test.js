/**
 * Tests for the command dispatcher
 */

import { test, describe, before, after } from 'node:test'
import assert from 'node:assert'
import { mkdtempSync, writeFileSync, rmSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { commands, loadCommand } from './dispatcher.js'

describe('loadCommand', () => {
  let dir
  let dirUrl

  before(() => {
    dir = mkdtempSync(join(tmpdir(), 'basicben-dispatch-'))
    dirUrl = pathToFileURL(dir + '/')
    writeFileSync(join(dir, 'ok.js'), 'export const meta = { description: "ok", usage: "ok" }\nexport async function run() {}\n')
    writeFileSync(join(dir, 'broken-dep.js'), "import 'basicben-no-such-package-xyz'\nexport async function run() {}\n")
    writeFileSync(join(dir, 'broken-file.js'), "import './no-such-sibling.js'\nexport async function run() {}\n")
  })

  after(() => rmSync(dir, { recursive: true, force: true }))

  const registry = {
    ok: 'ok.js',
    missing: 'not-written-yet.js',
    'broken-dep': 'broken-dep.js',
    'broken-file': 'broken-file.js'
  }

  test('loads a command module', async () => {
    const module = await loadCommand('ok', registry, dirUrl)
    assert.strictEqual(module.meta.description, 'ok')
  })

  test('an unknown command is null', async () => {
    assert.strictEqual(await loadCommand('nope', registry, dirUrl), null)
    assert.strictEqual(await loadCommand('toString', registry, dirUrl), null)
  })

  test('a listed command whose module is missing is null', async () => {
    assert.strictEqual(await loadCommand('missing', registry, dirUrl), null)
  })

  test('a missing package imported by the command is rethrown', async () => {
    await assert.rejects(loadCommand('broken-dep', registry, dirUrl), { code: 'ERR_MODULE_NOT_FOUND' })
  })

  test('a missing file imported by the command is rethrown', async () => {
    await assert.rejects(loadCommand('broken-file', registry, dirUrl), { code: 'ERR_MODULE_NOT_FOUND' })
  })
})

describe('command registry', () => {
  const files = new Set(readdirSync(new URL('../commands/', import.meta.url)))

  for (const [name, file] of Object.entries(commands)) {
    test(`${name} has a module with run() and meta`, async () => {
      assert.ok(files.has(file), `${file} exists`)
      const module = await loadCommand(name)
      assert.strictEqual(typeof module.run, 'function')
      assert.strictEqual(typeof module.meta?.description, 'string')
      assert.strictEqual(typeof module.meta?.usage, 'string')
    })
  }
})
