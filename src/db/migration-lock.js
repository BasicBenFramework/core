/**
 * The migration lock: one `basicben migrate` at a time.
 *
 * Postgres takes a session-level advisory lock on a client checked out for
 * the purpose. Everything else (SQLite, Turso, Postgres behind a
 * transaction-mode pooler) inserts a single row into `_migrations_lock`.
 */

import { hostname } from 'node:os'
import { randomUUID } from 'node:crypto'
import { Grammar } from './Grammar.js'

/** The lock-table backend's table. */
export const LOCK_TABLE = '_migrations_lock'

/**
 * The Postgres advisory lock key every `basicben migrate` takes. Arbitrary but
 * fixed: two runs agree on it because they agree on this number.
 */
export const POSTGRES_LOCK_KEY = 7261_0909_2026

/** How long a run waits for another to finish before giving up, by default. */
export const DEFAULT_LOCK_TIMEOUT = 10 * 60 * 1000
const LOCK_POLL_INTERVAL = 250

function grammarFor(db) {
  return new Grammar(db.driver || 'sqlite')
}

export function normalizeLockMode(mode) {
  if (mode === undefined || mode === null || mode === true || mode === 'auto') return 'auto'
  if (mode === false || mode === 'advisory' || mode === 'table') return mode
  throw new Error(`migrationLock must be 'auto', 'advisory', 'table' or false, not ${JSON.stringify(mode)}`)
}

/**
 * Whether a connection string looks like a transaction-mode pooler, where a
 * session advisory lock is not held by any one session: a Neon `-pooler`
 * host, or PgBouncer's conventional port.
 */
export function looksLikePooler(poolOptions = {}) {
  const url = String(poolOptions.connectionString ?? '')
  const host = String(poolOptions.host ?? '')
  const port = String(poolOptions.port ?? '')
  return /-pooler[.:/]/i.test(url) || /-pooler\./i.test(host) ||
    /:6432(?:\/|$|\?)/.test(url) || port === '6432'
}

/**
 * Postgres with a pool that can spare a session for the advisory lock.
 *
 * @param {Object} db
 * @param {'auto'|'advisory'|'table'} mode
 */
export function usesAdvisoryLock(db, mode = 'auto') {
  if (mode === 'table') return false
  if (!grammarFor(db).isPostgres() || typeof db.raw?.connect !== 'function') return false
  if (mode === 'advisory') return true

  const options = db.raw.options ?? {}
  // The lock holds one client for the whole run, so a pool of one would
  // leave nothing for the migrations themselves.
  if (Number(options.max ?? 10) < 2) return false
  return !looksLikePooler(options)
}

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms))

/**
 * Run `fn` holding the migration lock, waiting up to `timeout` ms for it.
 *
 * @param {Object} db
 * @param {number} timeout
 * @param {'auto'|'advisory'|'table'|(() => Promise<any>)} mode - or `fn`, for 'auto'
 * @param {() => Promise<any>} [fn]
 */
export async function withMigrationLock(db, timeout, mode, fn) {
  if (typeof mode === 'function') {
    fn = mode
    mode = 'auto'
  }
  if (usesAdvisoryLock(db, mode)) return withAdvisoryLock(db.raw, timeout, fn)
  return withLockRow(db, timeout, fn)
}

/**
 * Postgres: a session-level advisory lock on a client checked out for the
 * purpose. Session-level because the migrations themselves run in their own
 * transactions on other pooled clients; the lock only has to outlive them.
 */
async function withAdvisoryLock(pool, timeout, fn) {
  const client = await pool.connect()
  let releaseError

  try {
    const deadline = Date.now() + timeout
    for (;;) {
      const { rows } = await client.query('SELECT pg_try_advisory_lock($1) AS locked', [POSTGRES_LOCK_KEY])
      if (rows[0]?.locked) break
      if (Date.now() >= deadline) {
        throw new Error(
          `Another basicben migrate holds the migration lock (Postgres advisory lock ${POSTGRES_LOCK_KEY}). ` +
          `Waited ${Math.round(timeout / 1000)}s. It is released when that run's connection closes.`
        )
      }
      await sleep(LOCK_POLL_INTERVAL)
    }

    try {
      return await fn()
    } finally {
      try {
        await client.query('SELECT pg_advisory_unlock($1)', [POSTGRES_LOCK_KEY])
      } catch (err) {
        // Destroying the client ends the session, which releases the lock.
        releaseError = err
      }
    }
  } finally {
    client.release(releaseError)
  }
}

/**
 * Create the lock table if it is missing.
 *
 * This runs before there is a lock to hold, so two runs can race here. On
 * Postgres two CREATE TABLE IF NOT EXISTS at once can still fail on the
 * catalogue's unique index ("duplicate key value violates unique constraint
 * pg_type_typname_nsp_index"), and on SQLite the second can find the file
 * busy. Either way the other run is creating the same table, so the error is
 * retried, and a retry that finds the table there is done.
 */
export async function ensureLockTable(db) {
  const grammar = grammarFor(db)
  const sql = `
    CREATE TABLE IF NOT EXISTS ${grammar.escapeId(LOCK_TABLE)} (
      id INTEGER PRIMARY KEY,
      owner TEXT NOT NULL,
      acquired_at TEXT NOT NULL
    )
  `

  for (let attempt = 1; ; attempt++) {
    try {
      await db.exec(sql)
      return
    } catch (err) {
      const racing = /already exists|duplicate key|pg_type_typname|busy|locked/i.test(String(err?.message))
      if (!racing || attempt >= 5) throw err
      await sleep(50 * attempt)
    }
  }
}

/**
 * SQLite, Turso, and anything without a pool to hold a session on: one row
 * with a fixed primary key. Inserting it is taking the lock; a conflict means
 * someone else has it. Deleted, by owner, when the run ends.
 */
async function withLockRow(db, timeout, fn) {
  const grammar = grammarFor(db)
  const table = grammar.escapeId(LOCK_TABLE)
  const owner = `${hostname()}:${process.pid}:${randomUUID().slice(0, 8)}`
  const ph = (i) => grammar.placeholder(i)

  await ensureLockTable(db)

  const deadline = Date.now() + timeout
  for (;;) {
    let acquired = false
    try {
      const result = await db.run(
        `INSERT INTO ${table} (id, owner, acquired_at) VALUES (1, ${ph(0)}, ${ph(1)}) ON CONFLICT DO NOTHING`,
        [owner, new Date().toISOString()]
      )
      acquired = Number(result?.changes) === 1
    } catch (err) {
      // Another process mid-write on the same SQLite file: try again.
      if (!/busy|locked/i.test(String(err?.message))) throw err
    }
    if (acquired) break

    if (Date.now() >= deadline) {
      const holder = await db.get(`SELECT owner, acquired_at FROM ${table} WHERE id = 1`)
      throw new Error(
        `Another basicben migrate holds the migration lock` +
        (holder ? ` (${holder.owner}, since ${holder.acquired_at})` : '') +
        `. Waited ${Math.round(timeout / 1000)}s. ` +
        'If no other run is going, one crashed and left the lock behind: `basicben migrate:unlock` clears it.'
      )
    }
    await sleep(LOCK_POLL_INTERVAL)
  }

  let result
  let failure = null
  try {
    result = await fn()
  } catch (err) {
    failure = { err }
  }

  try {
    await db.run(`DELETE FROM ${table} WHERE id = 1 AND owner = ${ph(0)}`, [owner])
  } catch (releaseError) {
    // The migration's own error is the one worth seeing; a stuck lock row
    // is reported alongside it, not instead of it.
    const advice = `The migration lock could not be released (${releaseError.message}); \`basicben migrate:unlock\` clears it.`
    if (failure && failure.err instanceof Error) {
      failure.err.message += `\n${advice}`
    } else if (!failure) {
      throw new Error(`Migrations finished. ${advice}`)
    }
  }

  if (failure) throw failure.err
  return result
}
