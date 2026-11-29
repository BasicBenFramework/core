/**
 * Issue a token and return the plaintext.
 *
 * The plaintext is returned exactly once and never stored. If it is lost, the
 * only remedy is issuing another.
 *
 * @param {number} userId
 * @param {string} kind
 * @param {Object} [options]
 * @param {number} [options.ttl] - lifetime in ms
 * @param {Object} [options.metadata] - stored as JSON alongside
 * @returns {Promise<{ token: string, expiresAt: Date }>}
 */
export function issueToken(userId: number, kind: string, options?: {
    ttl?: number;
    metadata?: any;
}): Promise<{
    token: string;
    expiresAt: Date;
}>;
/**
 * Redeem a token, consuming it.
 *
 * Returns null for anything not currently valid — unknown, wrong kind, expired,
 * or already used — rather than distinguishing them, since the caller has no
 * safe use for the difference.
 *
 * @param {string} token
 * @param {string} kind
 * @returns {Promise<{ userId: number, metadata: Object|null }|null>}
 */
export function redeemToken(token: string, kind: string): Promise<{
    userId: number;
    metadata: any | null;
} | null>;
/**
 * Invalidate every outstanding token of a kind for a user.
 *
 * Called when the underlying fact changes — a verified address, a reset
 * password — so an older link cannot still be used.
 *
 * @param {number} userId
 * @param {string} kind
 * @returns {Promise<number>} rows affected
 */
export function revokeTokens(userId: number, kind: string): Promise<number>;
/**
 * @typedef {object} TokenRecord - a live token, without anything secret
 * @property {number} id
 * @property {number} userId - who it was issued to (or by, for a kind like an invitation)
 * @property {string} kind
 * @property {Object|null} metadata
 * @property {string} expiresAt - ISO-8601
 * @property {string} createdAt
 */
/**
 * The live tokens of one or more kinds: unused and unexpired, newest first.
 *
 * Neither the plaintext nor the hash is returned. The plaintext is never
 * stored, and the hash is a verifier, so handing it out would let a reader of
 * this list redeem the token. Use the `id` to revoke one.
 *
 * @param {string | string[]} kind
 * @param {Object} [options]
 * @param {number} [options.userId] - only this user's tokens
 * @returns {Promise<TokenRecord[]>}
 */
export function listTokens(kind: string | string[], options?: {
    userId?: number;
}): Promise<TokenRecord[]>;
/**
 * Look a token up without consuming it.
 *
 * For a page that shows what a link is for before the person acts on it, such
 * as an invitation's "you were invited as an editor". Returns null for
 * anything `redeemToken` would refuse. Redeem it when the person acts: a peek
 * proves nothing about the next request.
 *
 * @param {string} token
 * @param {string} kind
 * @returns {Promise<TokenRecord|null>}
 */
export function peekToken(token: string, kind: string): Promise<TokenRecord | null>;
/**
 * Revoke one token by id, as listed by `listTokens`.
 *
 * The row is marked used rather than deleted, like `revokeTokens`, so it can
 * no longer be redeemed and `pruneExpiredTokens` clears it later. Pass `kind`
 * and `userId` to scope the revocation, so an id taken from one list cannot
 * revoke a token of another kind or another user's.
 *
 * @param {number} id
 * @param {Object} [options]
 * @param {string} [options.kind]
 * @param {number} [options.userId]
 * @returns {Promise<boolean>} whether a live token was revoked
 */
export function revokeToken(id: number, options?: {
    kind?: string;
    userId?: number;
}): Promise<boolean>;
/**
 * Whether a live token was issued recently.
 *
 * The framework has no rate limiter, and resend is an outbound-mail trigger, so
 * the token table doubles as the cooldown — no new infrastructure required.
 *
 * @param {number} userId
 * @param {string} kind
 * @param {number} withinMs
 * @returns {Promise<boolean>}
 */
export function hasRecentToken(userId: number, kind: string, withinMs: number): Promise<boolean>;
/**
 * Delete expired and used tokens.
 *
 * Nothing calls this automatically — there is no scheduler. Run it from a cron
 * or an admin action.
 *
 * @param {Object} [options]
 * @param {number} [options.keepUsedFor] - retain used rows this long, for audit
 * @returns {Promise<number>} rows deleted
 */
export function pruneExpiredTokens(options?: {
    keepUsedFor?: number;
}): Promise<number>;
/**
 * SHA-256 of the token, hex encoded.
 *
 * @param {string} token
 * @returns {string}
 */
export function hashToken(token: string): string;
export namespace TOKEN_KINDS {
    let EMAIL_VERIFICATION: string;
    let PASSWORD_RESET: string;
    let TWO_FACTOR_CHALLENGE: string;
    let WEBAUTHN_CHALLENGE: string;
}
/**
 * - a live token, without anything secret
 */
export type TokenRecord = {
    id: number;
    /**
     * - who it was issued to (or by, for a kind like an invitation)
     */
    userId: number;
    kind: string;
    metadata: any | null;
    /**
     * - ISO-8601
     */
    expiresAt: string;
    createdAt: string;
};
