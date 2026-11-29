/**
 * @typedef {object} SealOptions
 * @property {string} [context] - a purpose label mixed into the key, e.g.
 *   `'settings v1'`. The same context must be given to `open`.
 */
/**
 * Encrypt a string for storage.
 *
 * @param {string} plaintext
 * @param {string | Buffer} [key] - defaults to APP_KEY
 * @param {SealOptions} [options]
 * @returns {string} `enc:v1:<iv>.<tag>.<ciphertext>`
 */
export function seal(plaintext: string, key?: string | Buffer, options?: SealOptions): string;
/**
 * Decrypt a value made by `seal`.
 *
 * Returns null rather than throwing when the value cannot be read: not sealed,
 * edited, or sealed under another key or context. Those look the same, and the
 * caller's response is the same either way. A missing key still throws, since
 * that is a configuration error rather than a bad value.
 *
 * @param {string | null | undefined} sealed
 * @param {string | Buffer} [key] - defaults to APP_KEY
 * @param {SealOptions} [options]
 * @returns {string | null}
 */
export function open(sealed: string | null | undefined, key?: string | Buffer, options?: SealOptions): string | null;
/**
 * Whether a value looks sealed. It says nothing about whether it opens.
 *
 * @param {unknown} value
 * @returns {value is string}
 */
export function isSealed(value: unknown): value is string;
/**
 * The 32-byte AES key for a key and optional context.
 *
 * @param {string | Buffer | undefined} key
 * @param {string} [context]
 * @returns {Buffer}
 */
export function deriveSealKey(key: string | Buffer | undefined, context?: string): Buffer;
/**
 * AES-256-GCM with a fresh 12-byte IV. The building block under `seal`, for a
 * module that keeps its own stored encoding (TOTP secrets do).
 *
 * @param {Buffer} plaintext
 * @param {Buffer} key - 32 bytes
 * @returns {{ iv: Buffer, tag: Buffer, ciphertext: Buffer }}
 */
export function encryptGcm(plaintext: Buffer, key: Buffer): {
    iv: Buffer;
    tag: Buffer;
    ciphertext: Buffer;
};
/**
 * The inverse of `encryptGcm`; null when the value does not authenticate.
 *
 * @param {{ iv: Buffer, tag: Buffer, ciphertext: Buffer }} parts
 * @param {Buffer} key - 32 bytes
 * @returns {Buffer | null}
 */
export function decryptGcm({ iv, tag, ciphertext }: {
    iv: Buffer;
    tag: Buffer;
    ciphertext: Buffer;
}, key: Buffer): Buffer | null;
/** The prefix every sealed value starts with. */
export const SEAL_PREFIX: "enc:v1:";
export type SealOptions = {
    /**
     * - a purpose label mixed into the key, e.g.
     * `'settings v1'`. The same context must be given to `open`.
     */
    context?: string;
};
