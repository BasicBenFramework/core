import { test, describe, before, after } from 'node:test'
import assert from 'node:assert'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { renderMail, interpolate } from './render.js'

describe('renderMail', () => {
  let root, site, pkg

  before(() => {
    root = mkdtempSync(join(tmpdir(), 'bb-mail-'))
    site = join(root, 'site')
    pkg = join(root, 'pkg')
    mkdirSync(site)
    mkdirSync(pkg)
    writeFileSync(join(pkg, 'welcome.txt'), 'Hi {{name}}, see {{url}}')
    writeFileSync(join(pkg, 'welcome.html'), '<p>Hi {{name}}</p>')
    writeFileSync(join(site, 'welcome.html'), '<h1>Welcome {{name}}</h1>')
    writeFileSync(join(site, 'only-site.txt'), 'site only')
  })

  after(() => rmSync(root, { recursive: true, force: true }))

  test('a single directory still works', () => {
    const out = renderMail('welcome', { name: 'Ben', url: 'https://x.test/?a=1&b=2' }, pkg)
    assert.strictEqual(out.text, 'Hi Ben, see https://x.test/?a=1&b=2')
    assert.strictEqual(out.html, '<p>Hi Ben</p>')
  })

  test('a list is searched in order, part by part', () => {
    const out = renderMail('welcome', { name: '<Ben>' }, [site, pkg])
    assert.strictEqual(out.html, '<h1>Welcome &lt;Ben&gt;</h1>', 'the HTML comes from the first directory')
    assert.strictEqual(out.text, 'Hi <Ben>, see ', 'the text falls through to the second')
  })

  test('the first directory wins when both have the part', () => {
    assert.strictEqual(renderMail('welcome', { name: 'A' }, [pkg, site]).html, '<p>Hi A</p>')
  })

  test('a template only one directory has is found', () => {
    assert.deepStrictEqual(renderMail('only-site', {}, [pkg, site]), { text: 'site only' })
  })

  test('a missing template names every directory searched', () => {
    assert.throws(() => renderMail('nope', {}, [site, pkg]), (err) => {
      assert.match(err.message, /No mail template named "nope"/)
      assert.ok(err.message.includes(`${site}/`) && err.message.includes(`${pkg}/`))
      return true
    })
  })

  test('an empty list is refused', () => {
    assert.throws(() => renderMail('welcome', {}, []), TypeError)
  })
})

describe('interpolate', () => {
  test('escapes HTML values, including quotes', () => {
    assert.strictEqual(interpolate(`<a title="{{t}}">`, { t: `"x" & 'y'` }), '<a title="&quot;x&quot; &amp; &#39;y&#39;">')
  })

  test('triple braces opt out of escaping', () => {
    assert.strictEqual(interpolate('{{{html}}}', { html: '<b>hi</b>' }), '<b>hi</b>')
  })
})
