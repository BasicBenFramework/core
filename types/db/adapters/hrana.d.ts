/**
 * Build a Hrana statement.
 */
export function buildStmt(sql: any, params: any, wantRows: any): {
    sql: any;
    args: any[];
    want_rows: boolean;
};
/**
 * JS value → Hrana Value.
 *
 * @param {*} value
 * @returns {Object}
 */
export function encodeValue(value: any): any;
/**
 * Hrana Value → JS value.
 *
 * @param {Object} value
 * @returns {*}
 */
export function decodeValue(value: any): any;
/**
 * Integers arrive as strings. Return a number when one is exact, and a BigInt
 * when it is not — silently rounding a rowid past 2^53 would be worse than
 * handing back a type the caller has to notice.
 *
 * @param {string|number} raw
 * @returns {number|bigint}
 */
export function toNumber(raw: string | number): number | bigint;
/**
 * StmtResult → array of row objects keyed by column name.
 */
export function decodeRows(result: any): any;
