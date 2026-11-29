# Changelog

## 0.12.0 — 2026-11-29

Core is embeddable: an app can be driven per request, with its config given
rather than found, which is the groundwork for running beyond Vercel
(Cloudflare Workers first). Nothing changes for an app that opts into none of
it.

### Added

- **`createServer({ config })` and `setConfig(config)`.** The config is given,
  for a bundle that cannot import `basicben.config.js` from cwd at run time.
  The server, `getDb`, `getMailer`, `getStorage` and the migrator all read it.
  Without it the file is read as before.
- **`app.handle(req, res)`** serves one request and never rejects. The
  `http.Server` is created lazily, by `listen()` or by reading `app.server`, so
  importing an app constructs none. `app.server.emit('request', req, res)`
  keeps working. `app.hasServer` says whether one exists.
- **Background work that survives the response:** `inBackground(label, job)`,
  `setWaitUntil(fn)`, `runWithWaitUntil(fn, callback)` and
  `settleBackground(timeoutMs?)` in `./server`. The `request.error` hook runs
  through it, and `app.stop()` waits up to 10 s for pending work.
- **Mail template sources:** a `renderMail` entry may be a function as well as
  a directory. `mailTemplates(record)` builds one from bundled files, and
  `mailDirectory(dir)` is the disk form.
- **`static.spaSource`:** the SPA fallback reads the shell, `404.html`,
  `routes.json` and prerendered pages through a source (`fileSource`,
  `memorySource`, or your own `read(path)`). `static.serve: false` keeps the
  fallback without serving files.

### Changed

- The SPA fallback reads its pages whole and compresses them in memory instead
  of streaming them. Its statuses and headers are the same, except that a
  compressed page now carries a `Content-Length`.
- `MemoryStore` starts its sweep timer on the first hit, not in the
  constructor. It also sweeps during a hit when a sweep is overdue.
- `create --headless` is accepted and does nothing: since CMS 0.15 headless is
  a setting (Settings → Public site), and every site starts headless.

## 0.11.0 — 2026-11-29

Dependencies, boundaries and dead code: core installs less, owns less of the
CMS's vocabulary, and has one way to route, escape and parse arguments.

### Breaking

- **`pg` is no longer installed automatically.** It moved from
  `optionalDependencies`, which npm installs by default, to an optional peer
  dependency. A Postgres app runs `npm install pg`; SQLite and Turso apps stop
  downloading its 13 packages. Without it, connecting fails with that install
  command in the error.
- **The `@vitejs/plugin-react` peer dependency is gone.** Nothing in core
  imports it. An app that uses it in its own `vite.config` keeps it in its own
  `package.json`.
- **Removed from the root barrel and `./server`:** the version helpers
  (`parseVersion`, `compareVersions`, `isNewer`, `isOlder`, `isEqual`,
  `satisfies`, `getChannel`, `incrementVersion`, from the removed update
  system) and the environment helpers (`getEnvironment`, `isCloud`,
  `isSelfHosted`, `getVersion`). Nothing used them.
- **Removed the `update.manage` capability** from `CAPABILITIES`, left over from
  the removed update system. Admins still pass any check for it through `*`.
- **CLI flags a command doesn't declare need `=` to carry a value**:
  `basicben test --test-name-pattern=login`, not `--test-name-pattern login`.
  Declared flags (`--port 3000`, `-p 3000`) work as before, and a flag before
  the command no longer swallows it (`--verbose dev` runs `dev`).
- **Removed nine orphaned stubs** (every non-`.ts` stub, `plugin.stub`,
  `vite.config.stub`). The `make:*` commands only ever used the `.ts` ones.
- `types/` now carries declarations only for what the package exports reach,
  so internal ones such as `types/cli/*`, `types/commands/*` and
  `types/db/migrator.d.ts` are gone. None were importable.

### Added

- **`definePermissions({ roles, defaultRole, capabilities?, unverified?,
  adminRoles? })`** in `./auth/permissions`, with `getPermissions()` and
  `resetPermissions()`: an app supplies its own roles and capabilities. The
  WordPress-style vocabulary stays the default, and `ROLES`, `DEFAULT_ROLE` and
  `CAPABILITIES` keep describing it.
- **`defineScopes(scopes, { implies? })`** in `./auth/api-tokens`, with
  `getScopes()` and `resetScopes()`: an app supplies its own token scopes. The
  `content:*` and `media:*` scopes stay the default.
- **`validate()` results carry `values`**: the declared fields that passed, so
  undeclared keys in a body never reach an insert.
- **`renderMail(name, data, dirs)`** accepts a list of template directories;
  each part comes from the first that has it. A single directory still works.
- **`@basicbenframework/core/auth/seal`**: `seal(plaintext, key?, { context? })`
  and `open(sealed, key?, { context? })`, AES-256-GCM in an `enc:v1:` format,
  plus `isSealed`. `open` returns `null` for anything unreadable.
- **`listTokens(kind | kinds, { userId? })`, `peekToken(token, kind)` and
  `revokeToken(id, { kind?, userId? })`** in `./auth/tokens`.
- **`signTimestamped(body, secret, timestamp)` and
  `verifyTimestamped(body, hexSignature, secret, { timestamp, tolerance?,
  now? })`** in `./webhooks`: the HMAC over `${timestamp}.${body}`, for
  receiving another service's webhooks with core.
- `basicben content:rerender` reads the tables to rerender from
  `content: { tables }` in basicben.config.js when none are named, defaulting
  to `posts` and `pages`.
- CI tests Node 24 as well as 25, since `engines` says `>=24`.

### Changed

- **Router is a builder for the app's route table.** There is one matcher.
  `router.applyTo(app)` keeps the router attached, so routes and groups added
  afterwards (including on `app.router`) go live instead of being ignored.
- **`request.error` fires for every request error**, from a bare `createApp`
  and with a custom `onError` too, and core has one default error and 404
  handler instead of two.
- **One `escapeHtml`** for mail templates, head tags, the sanitizer and the
  Markdown renderer (`src/content/escape.js`, safe in the browser). Head tags
  now escape `'`, and `escapeHtml(null)` returns `''`, not `"null"`.
- CLI colours use `util.styleText`: off when stdout isn't a terminal or
  `NO_COLOR` is set, and on with `FORCE_COLOR`, which was ignored before.
- CLI arguments are parsed with `util.parseArgs`. Each command declares its
  options in its own module (`export const meta`), and `basicben help
  <command>` reads them.
- `capabilitiesFor()` returns a copy, and `isValidRole('constructor')` is false.
- `create` mentions `npm install pg` for Postgres sites.

### Deprecated

- The CMS-domain `HOOKS` constants: `POST_*`, `PAGE_*`, `COMMENT_*`, `AUTH_*`,
  `ADMIN_*`, `EMAIL_VERIFICATION_SENT`, `EMAIL_VERIFIED`, `CONTENT_SAVE` and
  `CONTENT_DELETE`. Core never fires them; apps should own their hook names.
  They still exist.
- Importing the root `@basicbenframework/core`. Prefer the subpaths, which load
  only what they need.

### Fixed

- An async Router handler is awaited by the middleware chain, so a middleware's
  `await next()` resumes after the route finishes, not before.
- A command whose own import is missing fails with the real
  `ERR_MODULE_NOT_FOUND` instead of "coming soon".
- A `pg` that is installed but fails to load reports its own error instead of
  "npm install pg".
- The `query()` example in `db/index.js` was missing an `await`.

### Removed

- The unreachable `query(db, table, driver)` in `src/db/QueryBuilder.js`. No
  subpath exposed it; `query(table)` from `./db` is unchanged.
- The `test:app` script and `.npmignore`. `files` already decides what ships,
  and the tarball is unchanged without it.

### Internal

- The db adapters share one `normalizeParams`. The Hrana codec is in
  `db/adapters/hrana.js`, the migration lock in `db/migration-lock.js`, and the
  Markdown parser in `content/markdown-blocks.js` and
  `content/markdown-inlines.js`. `content/markdown.js` keeps the same exports.
- `createServer`'s middleware stack is in `server/core-middleware.js`, and
  route matching in `server/route-table.js`.
- `jwt.js` uses Buffer's `base64url`, with identical output.
- `npm run build:types` clears `types/` first, and `check:types` fails if a
  `types` path in `package.json` is not generated.

## 0.10.1 — 2026-11-27

### Added

- **Page transitions.** `createClientApp({ transitions: true })` animates each
  move to another page, back and forward included, with the browser's View
  Transitions API: a cross-fade by default, styled with `::view-transition-*`
  CSS. Browsers without it, and visitors who prefer reduced motion, navigate
  as before.

### Docs

- How to hydrate a prerendered page instead of rendering it again on load.

## 0.10.0 — 2026-11-25

Search engines and link previews. Before this, every URL of a BasicBen app was
served the same empty `<div id="root">` under one `<title>`, unknown paths
answered 200, and the home page was cached for a day.

### Added

- **Page metadata.** `createClientApp({ head })` sets site-wide defaults
  (`title`, `titleTemplate`, `description`, `siteUrl`, `image`, `locale`,
  `twitterSite`), a route's `head` (an object, or a function of its params)
  sets one page's, and `useHead()` sets what a page learns after fetching. The
  router keeps `<title>`, description, canonical, robots, Open Graph, Twitter
  and JSON-LD tags in step on navigation. Unmatched paths are `noindex`. Apps
  that set neither are left alone. `resolveHead`, `headTags` and `applyHead`
  are exported for custom setups.
- **Prerendering.** `prerender: true` in basicben.config.js (or
  `basicben build --prerender`) renders every route without params or guards
  to its own HTML file with its head tags, plus `404.html`, and with
  `head.siteUrl`, `sitemap.xml` and `robots.txt` (unless `public/` has one).
  `prerender.paths` adds paths such as `/posts/1`. The build keeps the clean
  shell and the route patterns in `dist/client/.basicben/`.
- **Real 404s.** After a prerendering build, `static: { spa: true }` serves a
  prerendered page at its path, the clean shell for client routes that were
  not prerendered, and `404.html` **with a 404 status** for paths no client
  route matches.
- **`trailingSlash: 'redirect'`** answers a GET or HEAD for `/about/` with a
  301 to `/about`, query kept.
- **Compression.** `serveStatic` sends text files of 1 KB and up with brotli
  or gzip, as the client accepts (`compress: false` turns it off). Range
  requests and untrusted mounts are never compressed.
- **Hash links scroll.** Navigating to `/page#section` scrolls to the element
  once the page has rendered, on first load too.

### Changed

- **Static cache policy by file kind.** HTML, `/` included, is `no-cache`
  (it was `max-age=86400`, so a deploy could leave the home page pointing at
  deleted assets for a day). Files under `immutable` paths — `/assets/` by
  default, where Vite writes hashed names — are `public, max-age=31536000,
  immutable`. Everything else keeps `maxAge`.
- **Text types carry `charset=utf-8`** in Content-Type (`text/html`,
  `text/css`, JavaScript, JSON, XML, plain text). `.webmanifest` is served as
  `application/manifest+json`.
- **The generated production entry** (apps without their own server) turns
  on `trailingSlash: 'redirect'`.

## 0.9.0 — 2026-11-24

This release finishes the items the November 2026 review left open: S13 and the
framework P1 list.

### Breaking changes

- **Inserts and updates must name their columns (S13).** `QueryBuilder.insert()` and
  `.update()` throw an error with `code: 'MASS_ASSIGNMENT'` unless the chain calls `only(...)`
  (the model's `fillable` list) or `unguarded()`. `unguarded()` keeps the old behaviour: every
  key except guarded ones, which means `id` unless `except()` says otherwise. `except()` on its
  own no longer permits a write. Raw `db.run()` is unaffected.

  ```js
  await users.insert(req.body)                        // 0.8: writes every key but id. 0.9: throws
  await users.only('name', 'email').insert(req.body)  // both: writes name and email
  await users.unguarded().insert(row)                 // 0.9: the 0.8 behaviour, said out loud
  ```

- **`req.query` keeps repeated keys.** `?tag=a&tag=b` is `{ tag: ['a', 'b'] }`; before, only the
  last value was kept. A key given once is still a string. Code that calls string methods on a
  query value should check `typeof` first.
- **Route params arrive URI-decoded.** `/tags/caf%C3%A9` gives `'café'`, not `'caf%C3%A9'`. A
  route that decoded its params itself now decodes twice. A malformed escape gets a plain `400`
  `{ "error": "Bad Request" }`, and is not logged as a server error. **`%2F` and `%5C` stay
  encoded** in the decoded value, uppercased, so a param or `_catchAll` never gains a separator
  it did not have: `/files/..%2F..%2Fetc%2Fpasswd` gives `'..%2F..%2Fetc%2Fpasswd'`, not
  `'../../etc/passwd'`. Real `..` segments (and `%2e%2e`) never reach a route, because URL
  parsing resolves them first.
- **Route literals are literal.** The `.` in `/feed.xml` used to match any character, and other
  regex characters in a path were live too.
- **Trailing slashes are ignored when matching.** `/about/` reaches the `/about` route. Before,
  it 404'd in production (`Router.match` already normalised them).
- **HEAD falls back to the GET route** when there is no HEAD route. Node sends no body. Before,
  HEAD got a 404.
- **`where(column, null)` is `IS NULL`**, and `where(column, '!=', null)` is `IS NOT NULL`.
  Before, they emitted `= NULL` and `!= NULL`, which match nothing. An ordering operator with
  null (`<`, `>=` …) throws.
- **`undefined` in a where clause throws** an error with `code: 'UNDEFINED_VALUE'`. That applies to
  `where`, `orWhere`, a group, and any member of a `whereIn` list. Only a literal `null` means IS
  NULL: `where('reset_token', req.query.token)` with no token must not match every row with no
  token. On 0.8 it bound `= NULL` and matched nothing.
- **`undefined` values in `insert()` and `update()` are left out**, not written as NULL. An
  update no longer clears a column because an input was missing, and an insert gets the
  column's default. Pass `null` to write NULL. An update whose only values are undefined throws
  "No valid columns".
- **LIKE ignores case on every dialect, the same way.** The builder emits
  `LOWER(col) LIKE LOWER(?) ESCAPE '\'`. Postgres LIKE was case-sensitive, and its default escape
  character (backslash) differed from SQLite's (none). The `LOWER()` call stops a plain index on
  the column from being used. SQLite and Turso fold ASCII only.
- **The client router redirects after render.** `auth` and `guest` guards navigate from an
  effect and render nothing until then. Before, they called `navigate()` during render.
- **Client route patterns use the server's matcher.** `*` is supported on its own or as a
  trailing `/*`; a `*` in the middle of a path is now literal.
- **HEAD responses carry the Content-Length** the GET would have sent, when the route ends the
  response with one `res.end(body)`.
- **The migrator creates `_migrations` when an operation runs**, not when `createMigrator()` is
  called. It also creates `_migrations_lock` on SQLite and Turso.

### Added

- `whereIn`, `whereNotIn`, `orWhere`, `orWhereIn`, `orWhereNull` and `orWhereNotNull`. Grouping
  takes a callback: `where(q => q.where(a).orWhere(b))`. `where(col, 'IN', [...])` expands as
  well. An empty IN list matches nothing, and an empty NOT IN list matches everything.
- `join` and `leftJoin`. Columns can be qualified (`posts.title`, `posts.*`) and aliased
  (`users.name as author`, `users as u`). `update()` and `delete()` refuse a join.
- `escapeLike()`, exported from `@basicbenframework/core` and `/db`.
- A migration lock: `migrate`, `migrate:rollback` and `migrate:fresh` cannot run twice at once.
  Postgres uses a session advisory lock. SQLite and Turso use a row in `_migrations_lock`. A run
  waits up to 10 minutes (the `lockTimeout` option of `createMigrator()`).
  - Postgres falls back to the lock row when an advisory lock would misbehave: a pool of one
    connection, which the lock would hold while every migration waited for it, or a connection
    that looks like a transaction-mode pooler (a Neon `-pooler` host, or port 6432 for
    PgBouncer), where the lock and the unlock can land on different server sessions.
  - `migrationLock` in basicben.config.js (or the `lock` option) chooses outright: `'auto'`,
    `'advisory'`, `'table'`, or `false` for no lock. Behind a pooler the heuristic doesn't
    recognise, set `'table'`.
  - The lock table's creation tolerates two runs creating it at once. A lock row that cannot be
    released is reported alongside the migration's own error, never instead of it.
- `basicben migrate:unlock` (and `migrator.unlock()`) clears a lock row left by a crashed run.
- `export const transaction = false` in a migration runs it outside the transaction wrapper, for
  `CREATE INDEX CONCURRENTLY`, `VACUUM` and `PRAGMA foreign_keys`.
- Client: `Link`, `useSearchParams` and `useSearch`. `navigate()` accepts a query string, a hash
  or a full URL; another origin is a full page load.
- Client config: `authEndpoint` (default `/api/user`; `false` skips the check), `logoutEndpoint`
  (default `/api/auth/logout`), `loginPath` (default `/login`) and `homePath` (default `/`).
- `Router.route()` URI-encodes the values it fills in, so they round-trip through the matcher.

### Fixed

- The server, `Router.match` and the client router share one matcher (`src/routing/match.js`).
  Production used the weakest of the three.
- `navigate('/x?y=1')` renders the `/x` route. Before, it rendered NotFound.
- Signed out, the client app's first render is the page rather than the Loading screen.
- `paginate()` was already safe against `NaN`: junk input falls back to the defaults. This
  release adds a test that no input reaches the SQL as `NaN` or `Infinity`.
