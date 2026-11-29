/**
 * The background runner: never throws, and hands its work to whichever
 * waitUntil the platform supplied.
 */

import { test, describe, afterEach } from 'node:test'
import assert from 'node:assert'
import { inBackground, setWaitUntil, runWithWaitUntil, settleBackground } from './background.js'

const tick = () => new Promise((resolve) => setImmediate(resolve))

/** Run fn with console.error captured. */
async function quietly(fn) {
  const logged = []
  const error = console.error
  console.error = (...args) => logged.push(args.join(' '))
  try {
    await fn()
  } finally {
    console.error = error
  }
  return logged
}

afterEach(() => setWaitUntil(null))

describe('inBackground', () => {
  test('runs the job without the caller waiting for it', async () => {
    let done = false
    let release
    const gate = new Promise((resolve) => { release = resolve })
    const run = inBackground('test', async () => { await gate; done = true })

    assert.strictEqual(done, false)
    release()
    await run
    assert.strictEqual(done, true)
  })

  test('a failure is logged with its label and never rejects', async () => {
    const logged = await quietly(async () => {
      await inBackground('mail', async () => { throw new Error('smtp down') })
      await inBackground('sync', () => { throw new Error('thrown synchronously') })
    })

    assert.deepStrictEqual(logged, ['[mail] failed: smtp down', '[sync] failed: thrown synchronously'])
  })

  test('hands the job to the process-wide waitUntil', async () => {
    const given = []
    setWaitUntil((promise) => given.push(promise))

    const run = inBackground('test', async () => {})

    assert.strictEqual(given.length, 1)
    assert.strictEqual(given[0], run)
  })

  test('a per-request waitUntil wins, and follows the request through awaits', async () => {
    const global = []
    const request = []
    setWaitUntil((promise) => global.push(promise))

    await runWithWaitUntil((promise) => request.push(promise), async () => {
      await tick()
      inBackground('test', async () => {})
    })
    inBackground('outside', async () => {})

    assert.strictEqual(request.length, 1, 'started inside the request: its waitUntil')
    assert.strictEqual(global.length, 1, 'started outside: the global one')
  })

  test('requests running at once keep their own waitUntil', async () => {
    const a = []
    const b = []

    await Promise.all([
      runWithWaitUntil((p) => a.push(p), async () => { await tick(); inBackground('a', async () => {}) }),
      runWithWaitUntil((p) => b.push(p), async () => { inBackground('b', async () => {}); await tick() })
    ])

    assert.strictEqual(a.length, 1)
    assert.strictEqual(b.length, 1)
  })

  test('a waitUntil that throws does not stop the job', async () => {
    setWaitUntil(() => { throw new Error('outside a request') })
    let ran = false

    const logged = await quietly(() => inBackground('test', () => { ran = true }))

    assert.strictEqual(ran, true)
    assert.match(logged[0], /\[test\] waitUntil failed: outside a request/)
  })

  test('setWaitUntil refuses what is not a function', () => {
    assert.throws(() => setWaitUntil('yes'), TypeError)
  })
})

describe('settleBackground', () => {
  test('waits for every job, including those a job starts', async () => {
    const order = []
    inBackground('outer', async () => {
      await tick()
      order.push('outer')
      inBackground('inner', async () => { await tick(); order.push('inner') })
    })

    await settleBackground()

    assert.deepStrictEqual(order, ['outer', 'inner'])
  })

  test('resolves at once with nothing pending', async () => {
    assert.strictEqual(await settleBackground(), true)
  })

  test('gives up after the timeout on a job that never settles', async () => {
    let release
    inBackground('stuck', () => new Promise((resolve) => { release = resolve }))

    assert.strictEqual(await settleBackground(20), false)

    release()
    assert.strictEqual(await settleBackground(), true)
  })
})
