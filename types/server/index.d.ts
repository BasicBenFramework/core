/**
 * Create a BasicBen server instance.
 *
 * `config` is the app's config, given rather than found: it is installed with
 * setConfig() before anything reads it, so the database, mail and storage see
 * it too. That is the form for a bundle (a Worker, a serverless function),
 * where `basicben.config.js` cannot be imported from cwd at run time:
 *
 *   import config from './basicben.config.js'
 *   const app = await createServer({ config })
 *
 * Without it, the file is read as before. Every other option overrides the
 * config for the server only.
 *
 * @param {Record<string, any> & { config?: Record<string, any> | Promise<Record<string, any>> }} [options]
 */
export function createServer(options?: Record<string, any> & {
    config?: Record<string, any> | Promise<Record<string, any>>;
}): Promise<{
    use: (...handlers: any[]) => /*elided*/ any;
    handle: (req: import("http").IncomingMessage, res: import("http").ServerResponse) => Promise<void>;
    readonly server: import("http").Server;
    readonly hasServer: boolean;
    get: (path: any, ...handlers: any[]) => /*elided*/ any;
    post: (path: any, ...handlers: any[]) => /*elided*/ any;
    put: (path: any, ...handlers: any[]) => /*elided*/ any;
    patch: (path: any, ...handlers: any[]) => /*elided*/ any;
    delete: (path: any, ...handlers: any[]) => /*elided*/ any;
    head: (path: any, ...handlers: any[]) => /*elided*/ any;
    options: (path: any, ...handlers: any[]) => /*elided*/ any;
    listen(port: any, callback: any): /*elided*/ any;
    close(callback: any): void;
}>;
export { createApp } from "./http.js";
export { cors } from "./cors.js";
export { addResponseHelpers, redirectTrailingSlash } from "./core-middleware.js";
export { Router, createRouter } from "./router.js";
export { bodyParser, json } from "./body-parser.js";
export { securityHeaders, DEFAULT_SECURITY_HEADERS } from "./security-headers.js";
export { appKey, assertAppKey } from "./app-key.js";
export { loadRoutes, loadMiddleware, loadConfig, setConfig } from "./loader.js";
export { inBackground, setWaitUntil, runWithWaitUntil, settleBackground } from "./background.js";
export { serveStatic, spaFallback, fileSource, memorySource } from "./static.js";
export { hooks, HOOKS } from "../hooks/index.js";
