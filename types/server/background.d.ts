/**
 * Install a process-wide `waitUntil`. `null` removes it.
 *
 * @param {((promise: Promise<unknown>) => void) | null} fn
 */
export function setWaitUntil(fn: ((promise: Promise<unknown>) => void) | null): void;
/**
 * Run `callback` with `waitUntil` as the one background work started inside it
 * is handed to. For an adapter that receives a context per request.
 *
 * @template T
 * @param {((promise: Promise<unknown>) => void) | null | undefined} waitUntil
 * @param {() => T} callback
 * @returns {T}
 */
export function runWithWaitUntil<T>(waitUntil: ((promise: Promise<unknown>) => void) | null | undefined, callback: () => T): T;
/**
 * Start `job` now, without waiting for it, and never let it throw.
 *
 * The catch is the point: an unhandled rejection would take a Node process
 * down on its default settings, over an email or a sync. A failure is logged as
 * `[label] failed: <message>`.
 *
 * @param {string} label - names the job in the log line
 * @param {() => unknown} job
 * @returns {Promise<void>} settles when the job does; never rejects
 */
export function inBackground(label: string, job: () => unknown): Promise<void>;
/**
 * Resolves once every job started so far has settled, including any those
 * jobs start themselves. For tests, and for a graceful shutdown.
 *
 * @param {number} [timeoutMs] - give up waiting after this long, so one job
 *   that never settles (a socket that hangs) cannot hold a shutdown forever
 * @returns {Promise<boolean>} true when everything settled, false on timeout
 */
export function settleBackground(timeoutMs?: number): Promise<boolean>;
