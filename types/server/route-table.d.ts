/**
 * Create an empty route table.
 *
 * `add(method, path, value)` stores any value against a compiled path.
 * `match(method, pathname)` returns `{ value, params }` for the first route
 * registered for the method, or null. A HEAD request with no HEAD route of
 * its own runs the GET route; Node sends no body for HEAD, so only the
 * headers go out.
 *
 * A param that is not valid percent-encoding throws an error with
 * `statusCode: 400` from match().
 */
export function createRouteTable(): {
    /**
     * @param {string} method
     * @param {string} path
     * @param {any} value
     */
    add(method: string, path: string, value: any): void;
    /**
     * @param {string} method
     * @param {string} pathname
     * @returns {{ value: any, params: Record<string, string> } | null}
     */
    match(method: string, pathname: string): {
        value: any;
        params: Record<string, string>;
    } | null;
};
/** The methods a route can be registered for. */
export const METHODS: string[];
