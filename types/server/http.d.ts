/**
 * Create a minimal HTTP server instance
 */
export function createApp(options?: {}): {
    use: (...handlers: any[]) => /*elided*/ any;
    handle: (req: import("node:http").IncomingMessage, res: import("node:http").ServerResponse) => Promise<void>;
    /**
     * The `http.Server`, created the first time it is read. Reading it is
     * what `listen()` does; `app.server.emit('request', req, res)` keeps
     * working for an entry written against the eager server.
     *
     * @returns {import('node:http').Server}
     */
    readonly server: import("node:http").Server;
    /** Whether the `http.Server` has been created. */
    readonly hasServer: boolean;
    get: (path: any, ...handlers: any[]) => /*elided*/ any;
    post: (path: any, ...handlers: any[]) => /*elided*/ any;
    put: (path: any, ...handlers: any[]) => /*elided*/ any;
    patch: (path: any, ...handlers: any[]) => /*elided*/ any;
    delete: (path: any, ...handlers: any[]) => /*elided*/ any;
    head: (path: any, ...handlers: any[]) => /*elided*/ any;
    options: (path: any, ...handlers: any[]) => /*elided*/ any;
    /**
     * Start listening
     */
    listen(port: any, callback: any): /*elided*/ any;
    /**
     * Close the server. With none created, there is nothing to close and
     * `callback` is called on the next tick.
     */
    close(callback: any): void;
};
/**
 * The default error handler, shared by createApp and createServer.
 *
 * Answers with the error's status (500 by default) and, outside production,
 * its message. An error after the response has started — a handler that threw
 * after res.json(), a stream that failed mid-body — cannot become an error
 * response: the response is cut off instead, so the client sees a failure
 * rather than a silently truncated body, and nothing calls setHeader on a sent
 * response (which throws ERR_HTTP_HEADERS_SENT).
 *
 * The request.error hook is fired by the app for every error, before this
 * runs, so a custom onError does not lose it.
 *
 * @param {any} err
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 */
export function defaultErrorHandler(err: any, req: import("node:http").IncomingMessage, res: import("node:http").ServerResponse): void;
/**
 * The default 404 handler, shared by createApp and createServer.
 *
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 */
export function defaultNotFoundHandler(req: import("node:http").IncomingMessage, res: import("node:http").ServerResponse): void;
