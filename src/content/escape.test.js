import { test } from 'node:test'
import assert from 'node:assert'
import { escapeHtml } from './escape.js'
import { escapeHtml as fromSanitize } from './sanitize.js'
import { escapeHtml as fromContent } from './index.js'
import { headTags } from '../client/head.js'

test('escapeHtml escapes & < > " and \'', () => {
  assert.strictEqual(escapeHtml(`<a href="x">Tom & 'Jerry'</a>`), '&lt;a href=&quot;x&quot;&gt;Tom &amp; &#39;Jerry&#39;&lt;/a&gt;')
})

test('null and undefined become empty; other values are stringified', () => {
  assert.strictEqual(escapeHtml(null), '')
  assert.strictEqual(escapeHtml(undefined), '')
  assert.strictEqual(escapeHtml(42), '42')
})

test('there is one implementation', () => {
  assert.strictEqual(fromSanitize, escapeHtml)
  assert.strictEqual(fromContent, escapeHtml)
})

test('head tags use it, apostrophes included', () => {
  const html = headTags({ title: `Ben's "blog"` })
  assert.ok(html.includes('<title>Ben&#39;s &quot;blog&quot;</title>'), html)
})
