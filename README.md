# BasicBen

> Ship faster with less. A full-stack framework for React. Zero runtime dependencies.

BasicBen gives you a productive, convention-driven structure for building React apps with a Node.js backend — without pulling in a bloated framework or locking you into vendor ecosystems.

---

## Why BasicBen?

Most JS frameworks make one of two mistakes: they do too much (Next.js, Remix) or they do nothing and leave you to wire everything yourself. BasicBen sits in the middle — conventions when you want them, escape hatches when you don't.

| Framework | Trade-off |
|-----------|-----------|
| Next.js / Remix | Too much magic, vendor lock-in |
| Express + Vite | Wire everything yourself |
| **BasicBen** | ✅ Conventions + control |

### Core Principles

- **Zero runtime dependencies** — HTTP server, router, JWT auth, validation — all written from scratch using Node.js built-ins
- **Laravel-inspired DX** — migrations, controllers, models, and scaffolding commands that feel familiar
- **No lock-in** — just React, Node.js, and Vite. Eject anytime — your code is still your code
- **Escape hatches** — every convention can be overridden via `basicben.config.js`

---

## Requirements

- Node.js 24+ (current LTS)

---

## Quick Start

```bash
npx @basicbenframework/create my-site
cd my-site
npm install
npm run migrate
npm run dev
```

Your site is running at `http://localhost:3000`: a working CMS, not a starter
skeleton. Authentication with two-factor and passkeys, posts and pages,
categories, tags, comments, a media library, a headless content API, and an
admin panel to manage them.

The CMS is a package, `@basicbenframework/cms`, and the site holds only its
own configuration and deploy files. Updating is
`npm install @basicbenframework/cms@latest` and `npm run migrate`, not a merge.
A site starts headless, for a front end elsewhere; **Settings → Public site**
turns the built-in theme on or off at any time, with no redeploy.

To change the CMS itself, fork
[BasicBenFramework/basicben](https://github.com/BasicBenFramework/basicben).

---

## Project Structure

A new site looks like this:

```
my-site/
├── basicben.config.js       # defineSite({ features, cors, mail, storage })
├── vite.config.ts           # plugins: [cms()]
├── index.html               # title and favicon
├── src/
│   ├── server/index.ts      # the CMS's server
│   ├── main.ts              # the CMS's admin
│   └── types/               # for your own controllers
├── vercel.json, api/        # Vercel, headless or with the theme
├── mail/                    # optional: replaces the CMS's template of that name
└── db/migrations/           # optional: your own, after the CMS's
```

`features` in `basicben.config.js` turns the CMS's features on: `analytics`,
`members`, `mysendbox`, `theme`. An empty list is the bare core.

---

## Importing

Import from the subpaths — `@basicbenframework/core/db`, `/auth`,
`/auth/permissions`, `/hooks`, `/validation`, `/mail` and so on, one per section
below. The root `@basicbenframework/core` still re-exports most of them, but
loading it loads db, mail, rate limiting, all of auth and WebAuthn whether the
app uses them or not.

The CMS's features (posts, pages, comments, media, the admin, feeds) are
documented in [BasicBenFramework/basicben](https://github.com/BasicBenFramework/basicben).

---

## Extending

Hooks are how you change what the framework does without forking it. They live
in `src/hooks.ts`, imported once by the server entry, so every listener is
registered before the first request.

```js
import { hooks, HOOKS } from '@basicbenframework/core/hooks'

// A filter — return the value, changed. Return { cancel: true, reason }
// to refuse the write entirely.
hooks.on('order.creating', async (data) => ({
  ...data,
  note: data.note.trim()
}))

// A notification — the return value is ignored.
hooks.on(HOOKS.MEDIA_UPLOADED, async ({ url }) => {
  await purgeCdn(url)
}, { name: 'cdn-purge' })
```

The filter/notification distinction is the thing to get right: a filter that
returns nothing replaces the value with undefined.

Core fires `server.*`, `request.*`, `content.render`, `media.*` and `mail.*`.
The other constants in `HOOKS` — `post.*`, `page.*`, `comment.*`,
`content.save/delete`, `auth.*`, `email.*`, `admin.*` — are the CMS's names, and
core never fires them. They still exist, but are deprecated: an app owns its
own hook names (any string works, as above), and core supplies the mechanism.

A listener that throws is contained and the others still run. Pass a `name` so
the logged error points at the culprit rather than only naming the hook.
`priority` takes a number, lower first, default 10. Set
`BASICBEN_DEBUG_HOOKS=1` for stack traces.

**Where hooks fire matters.** The registry is a singleton per JavaScript realm,
and the browser is a different realm from the server. `src/hooks.ts` is imported
by the server entry, so a hook fired in the browser would consult an empty
registry — which is why `admin.menu` fires on the server and reaches the UI
through an API.

### There is no plugin system

There was one. It wrapped exactly the calls above in an object with a name, a
version and an activation switch, and it was removed in 0.5.0.

A plugin could not be installed at runtime on any host that rebuilds from an
image, so the container bought nothing that `import` does not already do.
Shipping an extension as an npm package still works: install it, import it, call
`hooks.on`.

---

## CLI

```bash
# Development
basicben dev                       # Start Vite + Node dev server
basicben build                     # Bundle client + server for production
basicben build --static            # Build client only (for static hosts)
basicben start                     # Run production server
basicben test                      # Run tests with node --test

# Scaffolding
basicben make:controller <name>    # Generate a controller
basicben make:route <name>         # Generate a route file
basicben make:model <name>         # Generate a model
basicben make:migration <name>     # Generate a migration file
basicben make:middleware <name>    # Generate middleware (auth template if name is 'auth')

# Database
basicben migrate                   # Run all pending migrations
basicben migrate:rollback          # Roll back the last batch
basicben migrate:fresh             # Drop everything and re-run all
basicben migrate:status            # Show which migrations have run
basicben migrate:unlock            # Clear a lock left by a crashed migrate (not needed on Postgres)

# Content
basicben content:rerender          # Rebuild stored HTML from the Markdown source
basicben content:rerender posts    # Just one table
basicben content:rerender --dry-run

# Help
basicben help                      # Show all commands
basicben help <command>            # Show help for a specific command
```

Each command declares its own options (`export const meta` in
`src/commands/<name>.js`), parsed with Node's `util.parseArgs`; `help <command>`
lists them. A flag a command doesn't declare needs `=` to carry a value
(`basicben test --test-name-pattern=login`). Colour follows `util.styleText`:
off when output isn't a terminal or `NO_COLOR` is set, forced on by
`FORCE_COLOR`.

---

## Routing

### API Routes

Create a file in `src/routes/api/` and export a default function that receives the router:

```js
// src/routes/api/users.js
import { UserController } from '../../controllers/UserController.js'

export default (router) => {
  router.get('/api/users', UserController.index)
  router.get('/api/users/:id', UserController.show)
  router.post('/api/users', UserController.create)
  router.put('/api/users/:id', UserController.update)
  router.delete('/api/users/:id', UserController.destroy)
}
```

All files in `src/routes/api/` are registered automatically on startup.

The server, the `Router` and the client router share one matcher, so a pattern
means the same thing everywhere:

- **Params** (`/users/:id`, or part of a segment: `/feed/:name.xml`) match one
  segment and arrive URI-decoded: `/tags/caf%C3%A9` gives `req.params.tag === 'café'`.
  `%2F` and `%5C` stay encoded, so a param never carries a path separator: `..%2Fetc`
  stays `..%2Fetc`. A malformed escape gets a plain `400`.
- **Literals are literal.** The `.` in `/feed.xml` matches only a dot.
- **Trailing slashes don't matter.** `/about/` matches `/about`, and so does the reverse.
- **A trailing `*`** (`/files/*`) matches the rest of the path, including
  nothing, as `req.params._catchAll`.
- **HEAD** runs the GET route when there is no HEAD route of its own. Node sends
  the headers, including the GET's Content-Length, and drops the body.
- **`req.query`** keeps repeated keys: `?tag=a&tag=b` is `{ tag: ['a', 'b'] }`,
  and a key given once is a plain string. Check with `typeof` before calling
  string methods.

`createRouter()` is a builder for the app's route table, not a second
router: `router.applyTo(app)` registers its routes in the app, and routes or
groups added to it afterwards go live too. There is one default error and 404
handler, and every error that reaches it fires `request.error`, including from a
bare `createApp` and when a custom `onError` is set.

Before 0.9.0, production used a weaker matcher than `Router.match`. It had no
trailing-slash handling, no escaping and no decoding; it kept only the last of
a repeated query key; and HEAD got a 404.

### Client Routes

Client-side routing is configured in `src/routes/App.jsx`:

```js
// src/routes/App.jsx
import { createClientApp } from '@basicbenframework/core/client'
import { AppLayout } from '../client/layouts/AppLayout'
import { Home } from '../client/pages/Home'
import { Posts } from '../client/pages/Posts'

export default createClientApp({
  layout: AppLayout,
  routes: {
    '/': Home,
    '/posts': { component: Posts, auth: true },
  }
})
```

Route values are either a component or `{ component, auth, guest, layout }`.
`auth: true` redirects to `/login` when signed out; `guest: true` redirects to `/`
when signed in; `layout` overrides the default for that route. The redirect
happens in an effect after render, never during it.

The signed-in user is read on load from `/api/user` (with the stored bearer
token), and logout POSTs `/api/auth/logout`. All four paths are config:

```js
export default createClientApp({
  routes: { /* ... */ },
  authEndpoint: '/api/me',          // false: no check; nobody is signed in until setUser()
  logoutEndpoint: '/api/session/end', // false: don't tell the server
  loginPath: '/signin',             // where auth routes send signed-out visitors
  homePath: '/dashboard'            // where guest routes send signed-in ones
})
```

Navigate with `Link`, which renders a real `<a href>`, so it still opens in a
new tab on a modified click. `navigate()` takes a query string and hash too.

```js
import { Link, useNavigate, useSearchParams } from '@basicbenframework/core/client'

function Posts() {
  const [params, setParams] = useSearchParams()
  const page = Number(params.get('page') ?? 1)

  return (
    <>
      <Link to="/posts/new" className="button">New post</Link>
      <button onClick={() => setParams({ page: page + 1, tag: params.getAll('tag') })}>Next</button>
    </>
  )
}
```

`setParams` takes an object (an array repeats the key; null drops it), a string,
a `URLSearchParams`, or a function of the current params. It keeps the path,
and `{ replace: true }` replaces the history entry. `usePath()` is the pathname
alone, and `useSearch()` is the raw `?…` string.

Page changes can animate. `transitions: true` runs each move to another page
through the browser's [View Transitions API](https://developer.mozilla.org/en-US/docs/Web/API/View_Transition_API):
the old page is snapshotted, the new one rendered, and the two cross-fade —
back and forward too. Browsers without the API, and visitors who ask for
reduced motion, navigate as before; a hash on the same page only scrolls.

```js
export default createClientApp({ transitions: true, routes: { /* ... */ } })
```

```css
/* Keep the header still while the page under it fades. */
header { view-transition-name: site-header; }
::view-transition-old(root), ::view-transition-new(root) { animation-duration: 150ms; }
```

Two optional components round out the app shell:

```js
export default createClientApp({
  layout: AppLayout,
  Loading,    // shown while the initial auth check is in flight
  NotFound,   // shown when no route matches, wrapped in the default layout
  routes: { /* ... */ }
})
```

Without `NotFound` an unmatched path renders a bare `404 - Not Found` string with
no navigation, so it is worth supplying one. Pair it with `static: { spa: true }`
on the server, which is what lets a deep link reach the client router at all.

### Page metadata and prerendering

Give the app a `head`, and each route its own, and the router keeps `<title>`,
the description, canonical link, robots, Open Graph and Twitter tags in step
with the page:

```js
export default createClientApp({
  head: {
    title: 'My Site',                 // the home page's title, and og:site_name
    titleTemplate: '%s — My Site',    // or a function of the page title
    description: 'What the site is',  // for pages that set none
    siteUrl: 'https://example.com',   // canonical and og:url; the sitemap
    image: 'https://example.com/card.png'
  },
  routes: {
    '/': Home,
    '/about': { component: About, head: { title: 'About', description: 'Who we are' } },
    '/posts/:id': { component: Post, head: (params) => ({ title: `Post ${params.id}` }) },
  }
})
```

A route's `head` takes `title`, `fullTitle` (skip the template), `description`,
`canonical`, `image`, `noindex`, `type` and `jsonLd`. Unmatched paths are
`noindex`. For what a page learns only after fetching, call `useHead()` inside
it; it lays over the route's head for the current path and lapses on
navigation:

```js
const post = usePost(id)
useHead(post && { title: post.title, description: post.excerpt, image: post.image })
```

The router renders in the browser, so a crawler that does not run JavaScript
— most link previews, many search engines — sees one empty `<div id="root">`
for every URL. **Prerendering** fixes that at build time:

```js
// basicben.config.js
export default {
  prerender: true,   // or { paths: ['/posts/1'], entry, notFound, sitemap }
}
```

(or `basicben build --prerender`). Every route without params or guards is
rendered to its own HTML file with its head tags — `/` to `index.html`,
`/docs/routing` to `docs/routing.html` — plus `404.html` (noindex), and with
`siteUrl` set, `sitemap.xml` and a `robots.txt` (unless `public/` has one).
The browser still mounts the app as before, so nothing about how it behaves
changes. To keep the prerendered markup rather than draw the page again on
load, hydrate it in `src/main.jsx` — the dev server's shell is empty, so check:

```js
const root = document.getElementById('root')
const app = <App />
if (root.hasChildNodes()) ReactDOM.hydrateRoot(root, app)
else ReactDOM.createRoot(root).render(app)
```

Hydration needs the first render in the browser to match the prerender: state
read from `localStorage` or `matchMedia` belongs in an effect, not in
`useState`'s initial value. A component that reads `window`, `document` or
`localStorage` while rendering fails the build with the route named; move that
into an effect.

The server uses what the build wrote. With `static: { spa: true }`, a
prerendered path gets its page, a client route that was not prerendered gets
the clean app shell, and a path that matches no client route gets a real
**404** with `404.html` — not a 200 that search engines file as a soft 404.
Static hosts (Cloudflare Pages, Netlify, Vercel with `cleanUrls`) serve
`docs/routing.html` at `/docs/routing` and `404.html` for missing paths
themselves; on one of those, routes with params need the host's own rewrite to
the shell (`.basicben/shell.html`).

`trailingSlash: 'redirect'` in the server config answers `/about/` with a 301
to `/about`, so each page has one URL. The entry `basicben build` generates for
an app without its own server turns it on.

Static files are sent with a charset, compressed (brotli or gzip, for text of
1 KB and up), and cached by kind: HTML `no-cache`, Vite's hashed `/assets/`
for a year as `immutable`, everything else for `maxAge`.

---

## Controllers

Generate one with:

```bash
basicben make:controller UserController
```

```js
// src/controllers/UserController.js
import { User } from '../models/User.js'


export const UserController = {
  index: async (req, res) => {
    const users = await User.all()
    res.json(users)
  },

  show: async (req, res) => {
    const user = await User.find(req.params.id)
    if (!user) return res.status(404).json({ error: 'Not found' })
    res.json(user)
  },

  create: async (req, res) => {
    const user = await User.create(req.body)
    res.status(201).json(user)
  },

  update: async (req, res) => {
    const user = await User.update(req.params.id, req.body)
    res.json(user)
  },

  destroy: async (req, res) => {
    await User.destroy(req.params.id)
    res.status(204).send()
  }
}
```

---

## Databases

Three drivers: `sqlite` (the default), `postgres`, and `turso`.

| Driver | Use it for |
|---|---|
| `sqlite` | Local development, and single-node deployments with a persistent disk |
| `turso` | Hosted libSQL — SQLite semantics with no local disk, so it survives ephemeral hosts |
| `postgres` | PostgreSQL, and Neon, which is wire-compatible |

You usually do not have to name the driver. A connection string already says
which database it points at, so it is inferred from the URL:

```env
DATABASE_URL=./database.sqlite                       # sqlite
DATABASE_URL=postgres://user:pass@localhost/mydb     # postgres
TURSO_URL=libsql://your-db.turso.io                  # turso
TURSO_AUTH_TOKEN=your-token
```

An explicit `db.driver` in `basicben.config.js` always wins.

**Postgres needs `pg` installed:** `npm install pg`. It is an optional peer
dependency, so SQLite and Turso apps never download it, and a Postgres app that
forgot it fails at the first query with that install command in the error.

### Writing portable migrations

The migrator hands every `up` and `down` a grammar for the connected driver.
Use it for anything the two databases spell differently — a literal
`INTEGER PRIMARY KEY AUTOINCREMENT` is a SQLite-only migration, and Postgres
rejects it rather than adapting.

```js
export const up = async (db, grammar) => {
  await db.exec(`
    CREATE TABLE widgets (
      id ${grammar.autoIncrementPrimaryKey()},
      created_at ${grammar.timestampType()} DEFAULT CURRENT_TIMESTAMP
    )
  `)
}

export const down = async (db, grammar) => {
  await db.exec(grammar.dropTable('widgets'))
}
```

`dropTable` matters on rollback: Postgres refuses to drop a table another table
references unless told to `CASCADE`, and SQLite has no such clause. Generated
migrations already use all three.

Placeholders need no thought — write `?` and the Postgres adapter rewrites them
to `$1, $2, …`, leaving string literals and jsonb operators alone.

Every shipped migration and the whole test suite are exercised against real
Postgres, not just SQLite:

```bash
SMOKE_DATABASE_URL=postgres://user@localhost:5432/smoke ./scripts/smoke-test.sh
```

### Turso

Turso speaks libSQL, which is SQLite — so the SQL, the migrations and the query
builder are the same as the local file driver. There is nothing to port.

```env
TURSO_URL=libsql://your-db.turso.io
TURSO_AUTH_TOKEN=your-token
```

The adapter talks Hrana 3 over HTTP with `fetch` and needs no client library, so
it adds no dependency. `libsql://`, `https://`, `wss://` and `ws://` URLs are all
accepted; the last two are useful when pointing at a local `sqld`.

Transactions work as they do everywhere else, and the callback receives a
transaction-scoped connection:

```js
await db.transaction(async (tx) => {
  await tx.run('INSERT INTO posts (title) VALUES (?)', ['Hello'])
  await tx.run('UPDATE counters SET posts = posts + 1')
})
```

Two things worth knowing. Because HTTP is stateless, libSQL ties a transaction
together with a token passed on each request, which means statements inside one
are serialized — a transaction is not the place for concurrent work. And an
integer larger than `Number.MAX_SAFE_INTEGER` comes back as a `BigInt` rather
than a rounded number, since silently losing precision on a rowid would be worse
than returning a type you have to notice.

### PlanetScale

Not supported. It is MySQL, and there is no MySQL driver or grammar. Earlier
versions of the example configuration listed it; that was wrong.

---

## Models

Generate one with:

```bash
basicben make:model User
```

Models are thin wrappers around raw DB queries — no ORM, no magic. The
generated model uses the [query builder](#query-builder) and a `fillable` list;
raw SQL works just as well:

```js
// src/models/User.js
import { db } from '@basicbenframework/core/db'

export const User = {
  all: () => db.all(`SELECT * FROM users`),
  find: (id) => db.get(`SELECT * FROM users WHERE id = ?`, id),
  create: (data) => db.run(`INSERT INTO users (name, email) VALUES (?, ?)`, [data.name, data.email]),
  update: (id, data) => db.run(`UPDATE users SET name = ?, email = ? WHERE id = ?`, [data.name, data.email, id]),
  destroy: (id) => db.run(`DELETE FROM users WHERE id = ?`, id)
}
```

### Query builder

`db.table(name)` (or `query(name)`) returns a builder that escapes every
identifier and binds every value:

```js
import { db, escapeLike } from '@basicbenframework/core/db'

const posts = await (await db.table('posts'))
  .select('posts.id', 'posts.title', 'users.name as author')
  .join('users', 'posts.user_id', 'users.id')      // leftJoin() too
  .where('posts.status', 'published')
  .where('posts.deleted_at', null)                  // IS NULL; '!=' null is IS NOT NULL
  .whereIn('posts.category_id', [1, 2, 3])          // [] matches nothing
  .where(q => q.where('posts.featured', 1).orWhere('posts.title', 'LIKE', `%${escapeLike(term)}%`))
  .orderBy('posts.published_at', 'DESC')
  .paginate(req.query.page, req.query.perPage)      // junk input falls back to page 1, 15 per page
```

- `orWhere`, `orWhereIn`, `orWhereNull` and `orWhereNotNull` join with OR. AND
  binds tighter, as in SQL. Pass a callback to group.
- **LIKE ignores case on every dialect**, written as
  `LOWER(col) LIKE LOWER(?) ESCAPE '\'`. `escapeLike()` makes `%`, `_` and `\`
  in user input literal. SQLite and Turso fold ASCII only. Wrapping the column
  in `LOWER()` also stops a plain index on it from being used.
- `update()` and `delete()` refuse a join.
- **`undefined` is refused in a where clause.** Only `null` means IS NULL, so a
  missing input can't match every row with an empty column. In `insert()` and
  `update()` an undefined value is left out; pass `null` to write NULL.

#### Mass assignment

**Inserts and updates must name their columns.** Since 0.9.0 a write without
`only()` or `unguarded()` throws an error with `code: 'MASS_ASSIGNMENT'`:

```js
const users = await db.table('users')

await users.insert(req.body)                                   // throws
await users.only('name', 'email').insert(req.body)             // writes name and email, drops the rest
await users.only(User.fillable).where('id', id).update(req.body)
await users.unguarded().insert({ name, email, role: 'admin' }) // every key but id
```

- `only()` takes names or an array (a model's `fillable` list). Keys of the
  data outside it are dropped.
- `unguarded()` is the pre-0.9 behaviour: every key is written except guarded
  ones (`id`, or whatever `except()` lists). Use it for objects the code built
  itself, never for a request body.
- `except()` on its own no longer permits a write.

---

## Migrations

Generate a migration with:

```bash
basicben make:migration create_users
```

This creates a timestamped file in `db/migrations/`:

```js
// db/migrations/001_create_users.js
export const up = (db) => {
  db.run(`
    CREATE TABLE users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `)
}

export const down = (db) => {
  db.run(`DROP TABLE users`)
}
```

Then run:

```bash
basicben migrate
```

BasicBen tracks which migrations have run in a `_migrations` table. Running `migrate` again is always safe.

Each migration runs in a transaction together with the row that records it, so
a failure halfway leaves the schema as it was. Some statements refuse to run in
a transaction: Postgres's `CREATE INDEX CONCURRENTLY` and `VACUUM`, and SQLite's
`PRAGMA foreign_keys`, which is ignored there. A migration that needs one opts
out:

```js
export const transaction = false

export const up = (db) => db.exec('CREATE INDEX CONCURRENTLY IF NOT EXISTS posts_slug ON posts (slug)')
export const down = (db) => db.exec('DROP INDEX CONCURRENTLY IF EXISTS posts_slug')
```

Nothing is undone if it fails, so write it to be safe to run twice.

### Concurrent runs

`migrate`, `migrate:rollback` and `migrate:fresh` hold a lock, so two replicas
deploying at once can't both apply a migration. The second waits for the
first, up to 10 minutes, and then finds nothing left to do.

- **Postgres:** a session advisory lock. The server releases it if the process
  dies. It holds one pooled connection while migrations run on others, so with
  `poolSize: 1` the lock row below is used instead. So it is behind a
  transaction-mode pooler (a Neon `-pooler` host, port 6432), where a session
  lock isn't tied to one server session. For a pooler on any other address, set
  `migrationLock: 'table'` in basicben.config.js.
- **SQLite and Turso:** a row in `_migrations_lock`. A run that crashes leaves the
  row behind; the next run times out with a message naming the holder, and
  `basicben migrate:unlock` clears it.

`migrationLock` in basicben.config.js is `'auto'` (the default), `'advisory'`,
`'table'` or `false`. `createMigrator(dirs, connection, { lockTimeout, lock })`
changes the wait and the choice.

### Rolling back

```bash
basicben migrate:rollback    # Undo the last batch
basicben migrate:fresh       # Drop everything and start over
basicben migrate:status      # See what's run and what hasn't
```

### Migrations from more than one directory

An app whose schema ships in a package lists the package's directory before
its own, in `basicben.config.js`:

```js
export default {
  migrations: ['node_modules/some-cms/db/migrations', 'db/migrations']
}
```

- **Order:** directories run in list order, and files within one run
  lexically.
- **Names stay bare.** `_migrations` records `001_create_users`, not a path,
  so moving a file from one directory to another changes nothing recorded.
  For the same reason, a name found in two directories is refused before
  anything runs, naming both files.
- **Rollback and status** find a recorded name in whichever directory holds
  it. `make:migration` still writes to `db/migrations`.

---

## Middleware

Create a file in `src/middleware/` and export a default function. Middleware is loaded automatically before routes, in filename order.

```js
// src/middleware/auth.js
export default (req, res, next) => {
  const token = req.headers.authorization?.split(' ')[1]
  if (!token) return res.status(401).json({ error: 'Unauthorized' })
  // verify token...
  next()
}
```

---

## Validation

BasicBen includes a lightweight validation system with 20+ built-in rules:

```js
import { validate, rules } from '@basicbenframework/core/validation'

const result = await validate(req.body, {
  email: [rules.required, rules.email],
  password: [rules.required, rules.min(8)],
  age: [rules.optional, rules.integer, rules.between(18, 120)]
})

if (result.fails()) {
  return res.status(422).json({ errors: result.errors })
}

await User.create(result.values)   // email, password and age; nothing else
```

`result.values` holds the declared fields that passed, as given: an allowlist
of the input, so an extra key in a request body never reaches an insert. A field
the input left out is left out of `values`; `null` and `''` are kept, so a form
can clear a field. Rules return messages, not converted values, so nothing is
coerced.

### Built-in Rules

`required`, `optional`, `string`, `numeric`, `integer`, `boolean`, `array`, `email`, `url`, `min`, `max`, `between`, `in`, `notIn`, `regex`, `confirmed`, `different`, `length`, `alpha`, `alphanumeric`, `date`, `before`, `after`

### Database Rules

Two async rules query the database directly — useful for unique fields and foreign keys:

```js
await validate(req.body, {
  // Email must not already exist in users table
  email: [rules.required, rules.email, rules.unique('users')],

  // On update, exclude the current user's row
  // email: [rules.required, rules.email, rules.unique('users', 'email', userId)],

  // Referenced category must exist
  category_id: [rules.required, rules.exists('categories')]
})
```

### Custom Rules

```js
const uniqueEmail = async (value) => {
  const exists = await db.get('SELECT 1 FROM users WHERE email = ?', value)
  return exists ? 'Email already exists' : null
}

await validate(req.body, {
  email: [rules.required, rules.email, uniqueEmail]
})
```

---

## Authentication

BasicBen provides JWT helpers using Node's built-in `crypto` module — no `jsonwebtoken` dependency:

```js
import { signJwt, verifyJwt } from '@basicbenframework/core/auth'

// Sign a token
const token = signJwt({ userId: 1 }, process.env.APP_KEY, { expiresIn: '7d' })

// Verify a token
const payload = verifyJwt(token, process.env.APP_KEY)
if (!payload) {
  // Invalid or expired
}
```

The starter template includes a complete auth system:

```js
// src/middleware/auth.js
import { verifyJwt } from '@basicbenframework/core/auth'

export const auth = async (req, res, next) => {
  const token = req.headers.authorization?.replace('Bearer ', '')
  if (!token) return res.status(401).json({ error: 'Unauthorized' })

  const payload = verifyJwt(token, process.env.APP_KEY)
  if (!payload) return res.status(401).json({ error: 'Invalid token' })

  req.userId = payload.userId
  next()
}
```

Use it in your routes:

```js
// src/routes/api/posts.js
import { auth } from '../../middleware/auth.js'
import { PostController } from '../../controllers/PostController.js'

export default (router) => {
  router.get('/api/posts', auth, PostController.index)
  router.post('/api/posts', auth, PostController.store)
}
```

### Short-lived tokens

`@basicbenframework/core/auth/tokens` issues single-use tokens for links sent by
email — password resets, verification, invitations. The plaintext goes in the
link; only a SHA-256 hash is stored, in `auth_tokens`.

```js
import {
  issueToken, redeemToken, peekToken, listTokens, revokeToken, revokeTokens
} from '@basicbenframework/core/auth/tokens'

const { token } = await issueToken(user.id, 'password_reset', { ttl: 60 * 60 * 1000 })
const record = await redeemToken(token, 'password_reset')   // once; null after

await peekToken(token, 'invitation')                // read without consuming
await listTokens('invitation')                      // live ones, newest first
await listTokens(['invitation', 'password_reset'], { userId: 7 })
await revokeToken(id, { kind: 'invitation' })       // true if it was live
```

Records are `{ id, userId, kind, metadata, expiresAt, createdAt }`; the hash
never leaves the module.

### Sealing secrets

`seal` and `open` encrypt a string at rest with AES-256-GCM — an API key in a
settings table, say.

```js
import { seal, open } from '@basicbenframework/core/auth/seal'

const stored = seal(apiKey, process.env.APP_KEY, { context: 'settings' })
// 'enc:v1:<iv>.<tag>.<ciphertext>', base64url
const apiKey = open(stored, process.env.APP_KEY, { context: 'settings' })
```

`open` returns `null` for anything it cannot read — tampered, the wrong key, the
wrong `context`, not sealed at all — and `isSealed(value)` tells sealed values
from plain ones during a migration. `context` derives a key for one purpose, so
a value sealed for one use cannot be opened as another. Rotating the key makes
everything sealed with it unreadable.

---

## Mail

A transport is any async function taking a message, so adapting a client this
framework does not ship is a few lines. Four are built in.

| Transport | Use it for |
|---|---|
| `console` | The default. Logs the message instead of sending, so a new project works with no mail account |
| `smtp` | Any SMTP provider, or Mailpit locally |
| `resend` | Resend, via its SMTP relay |
| `http` | Providers with a JSON API — Postmark, Mailgun, SES |

```js
// basicben.config.js
mail: {
  from: process.env.MAIL_FROM || 'BasicBen <onboarding@resend.dev>',
  transport: process.env.RESEND_API_KEY ? 'resend' : 'console',
  apiKey: process.env.RESEND_API_KEY
}
```

The console transport prints the body, which is what makes a verification link
usable before any provider is configured — it appears in the terminal running
the dev server.

### SMTP

```js
mail: {
  from: 'App <noreply@example.com>',
  transport: 'smtp',
  host: process.env.SMTP_HOST,
  port: 587,
  user: process.env.SMTP_USER,
  pass: process.env.SMTP_PASS
}
```

Port 465 is implicit TLS; 587 connects in the clear and upgrades with STARTTLS.
**Credentials are never sent before the session is encrypted** — if a server
offers no STARTTLS on a submission port, the client refuses rather than leaking
the password. Set `requireTls: false` only for a local relay that has no
password either.

For Resend, `transport: 'resend'` is the same SMTP client pointed at
`smtp.resend.com` with the API key as the password.

### Testing locally

[Mailpit](https://mailpit.axllent.org) is an SMTP server with a web inbox, which
means you can exercise the real path without sending anything:

```bash
docker run -d -p 1025:1025 -p 8025:8025 axllent/mailpit
```

```js
mail: { transport: 'smtp', host: 'localhost', port: 1025 }
```

Messages appear at `http://localhost:8025`.

### Templates

`renderMail(name, data)` reads `mail/<name>.txt` and `mail/<name>.html` and
substitutes `{{placeholders}}`. Values are HTML-escaped in the HTML part and
left alone in the text part, so a URL with a query string survives intact. Use
`{{{key}}}` for markup you trust.

```js
import { sendMail, renderMail } from '@basicbenframework/core/mail'

await sendMail({
  to: user.email,
  subject: 'Confirm your email address',
  ...renderMail('verify-email', { name: user.name, verifyUrl })
})
```

The third argument is the template directory, `mail/` by default. Pass a list
to layer overrides — an app's own templates over a package's:

```js
renderMail('welcome', data, ['mail', packageMailDir])
```

Each part comes from the first directory that has it, so an app can replace
just the HTML of a template and keep the package's text part.

---

## Email Verification

Verification (the endpoints, the first-account rule, resends) is the CMS's: see
[BasicBenFramework/basicben](https://github.com/BasicBenFramework/basicben). Core supplies the tokens it is built on.

---

## Object Storage (R2, S3, and friends)

Media lives in object storage. Uploads go **straight from the browser to the
bucket** — this server signs a URL and records a row; the file bytes never pass
through Node.

```js
import { getStorage } from '@basicbenframework/core/storage'

const storage = await getStorage()

await storage.put('media/a.png', bytes, { contentType: 'image/png' })
await storage.get('media/a.png')          // → { body, contentType, size, etag }
await storage.head('media/a.png')         // → metadata, or null
await storage.delete('media/a.png')
await storage.list({ prefix: 'media/' })  // → { items, cursor }

storage.signedUrl('media/a.png', { method: 'PUT', expiresIn: 900 })
storage.publicUrl('media/a.png')
```

### One driver, not two

R2 speaks the S3 API, and so do MinIO, Backblaze B2 and DigitalOcean Spaces. The
difference between them is an endpoint and a region, so there is one driver and
no branching in application code. Moving from R2 to S3 is two lines of config.

```js
// basicben.config.js — Cloudflare R2
storage: {
  driver: 's3',
  endpoint: 'https://<account-id>.r2.cloudflarestorage.com',
  region: 'auto',
  bucket: process.env.S3_BUCKET,
  accessKeyId: process.env.S3_ACCESS_KEY_ID,
  secretAccessKey: process.env.S3_SECRET_ACCESS_KEY,
  publicUrl: 'https://cdn.example.com'   // optional CDN or custom domain
}

// AWS S3 — omit the endpoint, name a real region
storage: { driver: 's3', region: 'us-east-1', bucket: '…', /* keys */ }
```

Configure nothing and the `local` driver writes to `public/uploads`, so a new
project works before anyone has a cloud account.

### No AWS SDK

`@aws-sdk/client-s3` is tens of megabytes for what is, underneath, one HMAC
chain. SigV4 is HMAC-SHA256 and SHA-256, both already in `node:crypto`, so the
signer is written here and `dependencies` stays empty.

A hand-rolled signer is only worth trusting if it is checked against something
outside itself, so it is checked two ways: **AWS's own 34 published test
vectors**, stage by stage, and **a real MinIO server**, which is the only thing
that proves an actual S3 implementation accepts what it produces.

### How an upload works

```
Browser                    BasicBen                  R2 / S3
   │  POST /api/media/sign    │                         │
   │─────────────────────────>│  (validate, then sign)  │
   │  { uploadUrl, key,       │                         │
   │    ticket, headers }     │                         │
   │<─────────────────────────│                         │
   │  PUT <uploadUrl>  ────── file bytes ──────────────> │
   │  POST /api/media/confirm │                         │
   │─────────────────────────>│  HEAD, then INSERT      │
```

The content type and size are validated **before** anything is signed, because a
caller without a signed URL cannot upload at all — that is the enforcement point,
not a courtesy check. HTML, SVG and JavaScript are refused outright: a bucket
served from a domain hands those back with the type they were stored under,
which is same-origin script execution.

The stored key's extension comes from the **validated content type**, not the
filename: `photo.html` declared as `image/png` is stored as `…-photo.png`
(`.jpg`, `.png`, `.gif`, `.webp`, `.avif`, `.pdf`, `.txt`, `.md`, `.csv`,
`.mp4`, `.webm`, `.mp3`, `.ogg`, `.wav`; a custom allowed type keeps a harmless
extension or becomes `.bin`). On the local driver the signed PUT URL is bound to
the content type, and the `/uploads` mount sends `X-Content-Type-Options:
nosniff` and `Content-Security-Policy: sandbox` with every file, and serves any
HTML, SVG, XML or JavaScript that got there some other way as an
`application/octet-stream` download.

Two things a presigned URL does not do, and what is done about each:

**It does not cap the size.** A URL issued for a thumbnail will accept a
gigabyte. `confirm` therefore HEADs the stored object and deletes it if it came
back larger than allowed. The declared size is checked too, but only the stored
size is believed.

**It does not say who uploaded what.** The key travels through the browser, so
each signed upload carries a **ticket** — an HMAC over the key, the owner and the
expiry — checked at confirm time. Without it, a caller could confirm someone
else's object as its own media row. It is stateless, so there is no pending-upload
table to clean up.

### Hooks

`media.uploading` runs before signing and can rewrite the key or refuse the
upload; `media.uploaded` and `media.deleted` fire after the fact.

```js
hooks.on('media.uploading', (upload) => ({ ...upload, key: `tenant-7/${upload.key}` }))
hooks.on('media.uploading', (upload) => ({ ...upload, cancel: true, reason: 'Quota exceeded.' }))
```

---

## Content & Markdown

Posts and pages are written in Markdown. Every table storing content keeps two
columns: `content` holds the Markdown and is canonical, and `content_html` holds
the rendered, sanitized result.

```js
import { renderContent, excerpt, slugify } from '@basicbenframework/core/content'

const html = await renderContent('# Title\n\nSome **bold** text.')
const summary = excerpt(markdown, 200)   // plain text, cut at a word boundary
const url = slugify('Hello, World!')      // "hello-world"
```

Rendering happens **on save**, not per request — a blog is read far more often
than it is written. Models do it for you; `Post.create` and `Post.update` render
whenever `content` changes, so the two columns cannot drift apart.

Never render `content` as HTML. It is Markdown, and `content_html` is the column
that has been through the sanitizer.

### Why there is no Markdown dependency

The framework has no runtime dependencies, and this is the place that argument
usually breaks down: hand-writing a parser sounds like an XSS risk. It is the
reverse. CommonMark *requires* raw HTML to pass through verbatim — 64 of the
spec's 652 cases exist to pin that down — which is exactly why every
off-the-shelf parser tells you to sanitize its output.

This parser refuses those 64 cases on purpose. It escapes everything it reads
and emits only tags from its own vocabulary, so no input can become a tag.
`sanitizeHtml` still runs afterwards, as a second layer rather than the only one.

It is measured against the real CommonMark suite on every test run, and the
number is reported rather than claimed: **93% of the spec excluding the raw-HTML
sections**, which are the ones it will never pass by design.

### What is supported

Headings (ATX and setext), emphasis, strong, strikethrough, inline code, fenced
and indented code blocks, blockquotes, nested and tight/loose lists, links,
reference links, images, autolinks, tables, hard line breaks, backslash escapes,
and HTML entities. Headings get `id` anchors automatically.

### Sanitizing other HTML

The parser is safe on its own, but imported content — a WordPress export, a
a hook's output, a field you opened up to raw HTML — is not.

```js
import { sanitizeHtml } from '@basicbenframework/core/content'

sanitizeHtml(imported)                              // allowlist, drops the rest
sanitizeHtml(imported, { schemes: ['https'] })      // narrow the URL schemes
sanitizeHtml(imported, { allowed: { p: [], a: ['href'] } })
```

It is an allowlist: anything not named is removed. `script`, `style`, `iframe`,
`svg` and `math` are removed along with their contents; other unknown tags are
unwrapped so their text survives. Event handlers and `style` attributes never
pass. URLs are checked after entity decoding, so `&#x6A;avascript:` is caught.

Every `id` and `name` gets a `user-content-` prefix, so content cannot clobber
page globals (`<a id="config">` becoming `window.config`). Heading anchors carry
it too — `# Intro` renders `id="user-content-intro"`, and `headings()` returns
the same id — and an in-content `[link](#intro)` to an id in the same document
is rewritten to match. Pass `idPrefix: ''` to `renderContent`, `sanitizeHtml`
and `headings` for bare ids. A link with a `target` always gets
`rel="noopener noreferrer"` (a supplied `rel="opener"` is dropped), and the only
`<input>` that survives is a disabled checkbox.

For text rather than HTML, `escapeHtml(value)` escapes `& < > " '` and turns
`null` and `undefined` into `''`. It is the one escaper core uses everywhere —
mail templates, head tags, the Markdown renderer — and imports nothing, so it is
safe in the browser too.

### Extending the pipeline

A listener can post-process rendered HTML through the `content.render` filter —
syntax highlighting, lazy-loaded images, a table of contents:

```js
hooks.on('content.render', (html, { table, id }) =>
  html.replace(/<code>/g, '<code class="hljs">')
)
```

The filter runs **before** sanitization, never after. Sanitizing last and
unconditionally means no listener can put markup on the page the allowlist has not
seen.

The practical consequence, and the first thing you will hit writing a listener:
**your markup is subject to the allowlist too.** `<span class>`, `<code class>`
and `<img loading>` pass because they are on it; `<p class>` does not, and the
attribute will simply be gone. Widen the list rather than moving the filter:

```js
await renderContent(markdown, {
  allowed: { ...DEFAULT_ALLOWED, p: ['class'] }
})
```

### Rerendering

Stored HTML goes stale when the parser changes, the allowlist changes, or a
listener on `content.render` is added or removed:

```bash
basicben content:rerender
```

It only ever writes `content_html`, so it is safe to run repeatedly. With no
table named it rerenders `posts` and `pages`; an app with other tables lists
them in `basicben.config.js`:

```js
export default {
  content: { tables: ['articles', 'docs'] }
}
```

---

## Rate Limiting

```js
import { rateLimit } from '@basicbenframework/core/rate-limit'

router.post('/api/auth/login', rateLimit({ limit: 10, window: '15m' }), AuthController.login)
```

Refused requests get a 429 with `Retry-After`, and every response carries
`RateLimit-Limit`, `RateLimit-Remaining` and `RateLimit-Reset`.

### Sliding window

The window slides rather than resetting on a boundary. A fixed window lets a
caller spend the whole allowance at the end of one window and again at the
start of the next, so "5 per minute" would permit 10 in two seconds.

### Throttle or lock out

Add `blockFor` and exceeding the limit refuses for that long regardless of the
window — a throttle becomes a lockout:

```js
rateLimit({ limit: 5, window: '15m', blockFor: '15m' })
```

When the lockout lapses the count starts fresh, so the next single attempt does
not immediately re-lock.

### Where state lives

`MemoryStore` is the default: fast, per-process, and **the wrong choice for a
security control** — a restart clears it and a second instance cannot see it.
Use `DatabaseStore` when the limit is protecting something:

```js
import { rateLimit, DatabaseStore } from '@basicbenframework/core/rate-limit'
import { getDb } from '@basicbenframework/core/db'

const store = new DatabaseStore({ getDb })   // needs the rate_limits table
```

### Identifying the caller

By default the socket address. **`X-Forwarded-For` is ignored unless you set
`trustProxy`**, and that default is deliberate: the header is client-supplied,
so honouring it on a directly-exposed server lets anyone rotate their apparent
address and bypass every limit. Behind a proxy, set `trustProxy` to the number
of proxies in front of the app (`true` means one). The client address is then
read **from the right** of `X-Forwarded-For` — the entry your own proxy
appended — never the left-most entry, which the client controls. IPv4-mapped
addresses are keyed as IPv4 and IPv6 addresses by their /64.

Pass `key` to group differently — by account rather than by address, for
instance:

```js
rateLimit({ limit: 5, window: '15m', key: (req) => `email:${req.body?.email}` })
```

The scaffolded app applies **both** to login, because they stop different
attacks: by address catches one attacker working through many accounts, by
account catches many addresses working on one, which is what credential
stuffing looks like. A successful sign-in clears the counter, so someone who
mistyped their password twice is not left part-way to a lockout.

### Consuming directly

Where the subject is only known after some work — the user behind a session,
say — use the limiter rather than the middleware:

```js
import { createLimiter } from '@basicbenframework/core/rate-limit'

const limiter = createLimiter({ limit: 3, window: '15m', store })

const allowance = await limiter.consume(`verify-email:${user.id}`)
if (!allowance.allowed) {
  return res.json({ error: 'Try again shortly.', retryAfter: allowance.retryAfter }, 429)
}
```

`peek()` reports the state without counting, and `reset(key)` clears it.

---

## Two-Factor Authentication

An authenticator app (TOTP) as a second factor, with recovery codes for when the
phone is gone. Zero dependencies — `node:crypto` has everything RFC 6238 needs.

The endpoints ship in the TypeScript template. The primitives are exported, so
any app can wire its own.

### How a login changes

With a factor enrolled, a correct password is no longer a session:

```
POST /api/auth/login
  ├─ no factor enrolled  → { user, token }                    (unchanged)
  └─ factor enrolled     → { twoFactorRequired: true, challenge, methods }

POST /api/auth/2fa/verify   { challenge, code }
  → { user, token }
```

The challenge is **not** a token. It is a single-use row in `auth_tokens` with a
five-minute life, never a JWT — so `verifyJwt` cannot return one and it cannot
be mistaken for a session, which would bypass the second factor entirely.

### Enrolling

```
POST   /api/auth/2fa/totp/setup     # password required; returns secret + otpauth URI
POST   /api/auth/2fa/totp/confirm   # a working code enables it, returns recovery codes
DELETE /api/auth/2fa/totp           # password required
GET    /api/auth/2fa                # what is enrolled
POST   /api/auth/2fa/recovery/rotate
```

Setup generates a secret but **enables nothing**. Enrolment completes only when
a working code proves the authenticator was actually configured — enabling on
generation is how people lock themselves out.

Adding or removing a factor requires the current password even though the caller
is signed in. Without that, a stolen session becomes permanent account takeover:
the attacker enrols their own factor and locks the owner out.

The setup response returns the `otpauth://` URI rather than a QR image. Encoding
one is several hundred lines for something the client renders in a few, and it
keeps the secret out of anything the server might cache.

### What protects the code

A six-digit code is a million possibilities, which is not many at network speed,
so **the limit on guesses is the security argument**. Five failures lock the
factor for fifteen minutes. Verification also records the accepted time step: a
code stays valid for its whole 30-second window, so without that an intercepted
code could be replayed inside it.

Secrets are stored encrypted with AES-256-GCM under a key derived from
`APP_KEY`. That means **rotating `APP_KEY` invalidates every enrolled secret** —
treat it as a migration requiring re-enrolment, not a config change.

Recovery codes are hashed with scrypt rather than SHA-256, unlike the URL tokens:
they are short and human-transcribed, so a fast hash would let a leaked table be
brute-forced offline. Each is single use, and using one is a full second factor.

### Passkeys

WebAuthn as a second factor, alongside TOTP behind the same verify endpoint.

```
GET    /api/auth/passkeys           # what is enrolled
POST   /api/auth/passkeys/options   # password required; options for credentials.create()
POST   /api/auth/passkeys/verify    # store the new credential
DELETE /api/auth/passkeys/:id       # password required
POST   /api/auth/passkey/options    # sign-in: options for credentials.get()
```

Configure the relying party before anyone enrols:

```env
APP_URL=https://example.com
WEBAUTHN_RP_ID=example.com          # defaults to the APP_URL hostname
WEBAUTHN_ORIGINS=https://example.com
```

**Passkeys are bound to the RP ID.** A credential enrolled on `example.com`
does not work on `app.example.com` unless you set the parent domain, and
changing it later invalidates every enrolled passkey. WebAuthn also requires a
secure context, so it works on HTTPS or `localhost` and nowhere else.

#### What is verified, and what is not

**Attestation is not verified.** Registration extracts the public key but does
not check the authenticator's certificate chain — that means parsing X.509,
tracking a metadata service, and deciding which manufacturers to trust.
Consumer sites do not do it, and doing it badly is worse than not doing it. The
options request asks for `attestation: "none"` accordingly. If you need to
prove a credential came from particular hardware, this is not enough.

**ES256 and RS256 only.** Between them they cover Apple, Google, Windows Hello
and every modern security key.

Everything else is checked, and each of these is an authentication bypass if
skipped rather than merely a bug: the ceremony type, so a registration cannot
be replayed as a sign-in; the challenge, compared in constant time against one
the server issued and stored; the origin, against an allowlist; the RP ID hash;
user presence, and user verification when required; that the credential
presented is the one being verified; and the signature itself.

The signature counter is checked when both sides report a non-zero value. Many
passkeys — Apple's and Google's included — always report zero, so zero means
"not supported" rather than "cloned".

### Using the primitives directly

```js
import { generateSecret, totp, verifyTotp, otpauthUri } from '@basicbenframework/core/auth/totp'

const secret = generateSecret()
const uri = otpauthUri({ secret, label: user.email, issuer: 'My App' })

const result = verifyTotp(secret, submittedCode, { lastStep: user.totp_last_step })
if (result.valid) {
  // persist result.step — this is the replay guard
}
```

---

## Roles & Permissions

Users have a role, and routes are gated on capabilities rather than on merely
being logged in. Core ships a WordPress-style default vocabulary, in which new
accounts default to `subscriber`:

| Role | Can |
|------|-----|
| `admin` | Everything, including settings and API tokens |
| `editor` | Create, edit, publish, and delete any content; moderate comments |
| `author` | Create and publish their own posts; upload media |
| `contributor` | Write their own drafts; cannot publish or upload |
| `subscriber` | Comment only |

Gate a route with `requireCapability`:

```js
import { requireCapability } from '@basicbenframework/core/auth/permissions'

export default (router) => {
  router.put('/api/settings', auth, requireCapability('settings.manage'), SettingsController.update)
}
```

Capabilities ending in `.own` apply only to records the user owns. Pass a
`loadResource` function and the check compares the record's `user_id` (or
`author_id`) against the current user:

```js
router.put(
  '/api/posts/:id',
  auth,
  requireCapability('post.edit', {
    loadResource: (req) => Post.find(Number(req.params.id))
  }),
  PostController.update
)
```

An `author` holds `post.edit.own`, so that route lets them edit their own posts
and returns 403 for anyone else's. An `editor` holds `post.edit` outright and
can edit all of them.

To check a capability directly:

```js
import { can } from '@basicbenframework/core/auth/permissions'

if (!can(req.user, 'post.publish')) {
  return res.json({ error: 'Forbidden' }, 403)
}
```

### Your own roles

An app with a different domain replaces the vocabulary once, at startup, before
the first request:

```js
import { definePermissions } from '@basicbenframework/core/auth/permissions'

definePermissions({
  roles: {
    owner: ['*'],
    clerk: ['order.view', 'order.refund.own'],
    customer: []
  },
  defaultRole: 'customer',
  capabilities: ['order.view', 'order.refund.own'],  // optional: catches typos
  adminRoles: ['owner', 'clerk']                      // optional: who requireAdminArea admits
})
```

`can`, `capabilitiesFor`, `isValidRole`, `requireCapability`, `requireRole` and
`requireAdminArea` then use it. Invalid input throws and leaves the current
vocabulary in place. `ROLES`, `DEFAULT_ROLE` and `CAPABILITIES` keep describing
the defaults; `getPermissions()` returns the active one, and
`resetPermissions()` restores the defaults (for tests).

`req.user` is `{ id, role }`, populated by the auth middleware from the JWT.
Because the role travels in the token, a role change takes effect when the token
is reissued — reload the user and pass the fresh record to `can()` where that
matters.

---

## Headless API

The content API (`/api/v1`, its endpoints, public reads, the token admin) is the
CMS's: see [BasicBenFramework/basicben](https://github.com/BasicBenFramework/basicben). The pieces below are core's.

### API tokens

`@basicbenframework/core/auth/api-tokens` issues long-lived bearer tokens. The
plaintext is returned once; only a SHA-256 hash is stored, so a copy of the
database does not hand over working credentials. The `bb_` prefix is what lets
one `Authorization: Bearer` header carry either a token or a user session:
middleware picks the verifier from the prefix rather than trying both.

The default scopes are `content:read`, `content:write`, `media:read` and
`media:write`, and a write scope grants the matching read. An app with other
resources replaces them:

```js
import { defineScopes } from '@basicbenframework/core/auth/api-tokens'

defineScopes(['orders:read', 'orders:write'], {
  implies: { 'orders:write': ['orders:read'] }
})
```

`createApiToken` then accepts and `hasScope` checks those; `getScopes()` reports
the active list and `resetScopes()` restores the defaults. `SCOPES` keeps
describing the defaults.

### Webhooks

`deliver()` from `@basicbenframework/core/webhooks` POSTs a signed event:

```
POST /your-hook
X-BasicBen-Event: post.created
X-BasicBen-Timestamp: 1787040000
X-BasicBen-Signature: sha256=<hex>

{ "id": 7, "slug": "hello", "event": "post.created", "at": "2026-08-18T…" }
```

The signature is an HMAC-SHA256 of `` `${timestamp}.${body}` `` — the
`X-BasicBen-Timestamp` value, a dot, and the exact body — keyed with the secret
passed to `deliver()` (a dedicated `WEBHOOK_SECRET`; receivers must hold it, so
never `APP_KEY`). `deliver()` throws if the secret is missing. Verify over the
**raw** bytes — a parsed and re-serialised body does not reproduce it, which is
what `bodyParser({ skip })` exists for — and pass the timestamp, so a captured
delivery older than five minutes is refused:

```js
import { verify } from '@basicbenframework/core/webhooks'

const ok = verify(rawBody, req.headers['x-basicben-signature'], process.env.WEBHOOK_SECRET, {
  timestamp: req.headers['x-basicben-timestamp']   // tolerance: 300 seconds by default
})
if (!ok) return res.json({ error: 'Bad signature' }, 401)
```

`event` and `at` are always the framework's: `data` cannot override them.

Receivers must be public addresses. Each host is resolved and loopback,
private (RFC 1918), link-local (including the `169.254.169.254` metadata
service), IPv6 unique-local, CGNAT and other non-public ranges are refused, so
a configured receiver URL cannot make the server POST to its own network.
Pass `allowPrivate: true` to `deliver()` for an internal receiver. Redirects are
not followed and response bodies are discarded.

Delivery is **at-most-once**: a failure is logged and dropped, with no retry
queue. A durable one needs a table and a worker, and an in-memory retry loop
would lose everything on the next deploy while looking like a guarantee. Poll as
a backstop if you cannot miss an event.

To receive **another** service's webhooks signed the same way (HMAC-SHA256 over
`` `${timestamp}.${body}` ``, hex), parse its header yourself and use the
primitive:

```js
import { verifyTimestamped } from '@basicbenframework/core/webhooks'

const ok = verifyTimestamped(rawBody, parts.v1, secret, {
  timestamp: parts.t,   // required; signed exactly as given
  tolerance: 300        // seconds
})
```

The comparison is constant-time and accepts either hex case.
`signTimestamped(body, secret, timestamp)` returns the hex digest.

### Caching

`@basicbenframework/core/etag` gives a response an `ETag`, and `If-None-Match`
gets a `304` with no body. Static files get the same, plus `Accept-Ranges` and
real `206` responses so media can be seeked and resumed.

### CORS

```js
export default {
  cors: {
    origin: ['https://blog.example.com'],
    credentials: true
  }
}
```

`origin` takes a string, an array, or a function. `'*'` together with
`credentials: true` is refused with a warning rather than honoured — browsers
reject that pairing, so it would break every credentialed request silently.

---

## Testing

`basicben test` runs Node's built-in test runner (`node --test`) — nothing to
install. With no arguments it runs `tests/**/*.test.{js,mjs,ts}` and
`src/**/*.test.{js,mjs,ts}`; Node 24 strips TypeScript types itself.

```bash
basicben test                              # Run once
basicben test --watch                      # Watch mode
basicben test --coverage                   # With coverage report
basicben test tests/auth.test.js           # Specific files or globs
basicben test --test-name-pattern=login    # Any other flag goes to node --test
```

```js
// tests/UserController.test.js
import { describe, test, mock } from 'node:test'
import assert from 'node:assert'
import { UserController } from '../src/controllers/UserController.js'

describe('UserController', () => {
  test('returns users list', async () => {
    const res = { json: mock.fn() }
    await UserController.index({}, res)
    assert.strictEqual(res.json.mock.callCount(), 1)
  })
})
```

---

## Environment Variables

BasicBen uses Node 20's built-in `--env-file` support. No `dotenv` required.

Create a `.env` file at your project root:

```env
PORT=3000
DATABASE_URL=./database.sqlite
APP_KEY=your-secret-key
```

A `.env.example` is included in every new project. Commit that, not `.env`.

`APP_KEY` signs local storage URLs and upload tickets. In production
(`NODE_ENV=production`) the server **refuses to start** without one of at least
32 characters; new projects get a random 64-character key. In development a
missing key is replaced by a random per-process key, with a warning — signed
URLs then do not survive a restart.

---

## Configuration

Override defaults in `basicben.config.js` at your project root:

```js
// basicben.config.js
export default {
  // Server port (API)
  port: 3001,

  // CORS settings.
  //
  // '*' with credentials: true is refused by browsers, so the framework warns
  // and drops the credentials header. Name your origins to allow credentialed
  // cross-origin requests:
  //
  //   origin: ['https://blog.example.com'],
  //   credentials: true
  cors: {
    origin: '*',
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'],
    credentials: false
  },

  // Body parser. `skip` takes a path prefix, a list of them, or a predicate,
  // and leaves the request stream unread — which is what a route needing the
  // raw bytes requires. Webhook signature verification is the usual case.
  bodyParser: {
    limit: '1mb',
    skip: ['/api/webhooks/']
  },

  // Static files
  static: {
    dir: 'public',
    // Serve index.html for unmatched client routes so deep links and refreshes
    // work in production. API paths and requests for files with an extension
    // fall through, so they still 404 correctly.
    spa: true
  },

  // Database — 'sqlite', 'postgres' or 'turso'.
  // Omit driver and it is inferred from the URL scheme.
  db: {
    driver: 'sqlite',
    url: process.env.DATABASE_URL || './data.db'
  },

  // Migration directories, in the order they run. Default: 'db/migrations'.
  // See "Migrations from more than one directory".
  migrations: ['db/migrations'],

  // Security headers, on by default: X-Content-Type-Options: nosniff,
  // Referrer-Policy: strict-origin-when-cross-origin, X-Frame-Options: DENY,
  // Content-Security-Policy: frame-ancestors 'none', and in production
  // Strict-Transport-Security. Override one by name, `false` to drop it, or
  // set the whole option to false. A handler that sets its own header wins.
  securityHeaders: {
    frameOptions: 'SAMEORIGIN',
    contentSecurityPolicy: "frame-ancestors 'self'"
  },

  // Auto-load routes from src/routes (default: true)
  autoloadRoutes: true,

  // Auto-load middleware from src/middleware (default: true)
  autoloadMiddleware: true
}
```

**A config that fails to load stops the app.** No `basicben.config.js` means
the defaults. A file that exists but can't be imported (a syntax error, an
import that doesn't resolve, an error it throws) is an error for every
command, naming the file and the reason. Before 0.8.0 it was logged and
replaced by defaults, so a typo ran the app with no CORS allowlist and
console mail, and nothing failed.

**One copy of the framework per process.** The hook registry and the
database connection live in the framework's modules, so two copies would
mean two of each, and a listener registered with one would never fire. A
second copy from another location (a bad dedupe, `npm link`, or a server
build that bundles the framework) refuses to load, naming both. Install one
copy, and keep `@basicbenframework/core` in `ssr.external`.

---

## Hook System

BasicBen includes a WordPress-inspired hook system for extensibility:

```js
import { hooks, HOOKS } from '@basicbenframework/core/hooks'

// Register a callback
hooks.on(HOOKS.REQUEST_BEFORE, async (ctx) => {
  console.log('Request:', ctx.req.url)
  return ctx
})

// Fire a hook
await hooks.fire('custom.event', { data: 'value' })

// Filter data through callbacks
const result = await hooks.filter('content.render', htmlContent)
```

### Actions vs Filters

Hooks come in two flavors:

- **Actions** are fired with `hooks.fire(name, ctx)`. Callbacks run for side effects (logging, notifications, cache invalidation). The return value is **ignored** — if you mutate `ctx`, the mutation is visible to later callbacks and to the caller.
- **Filters** are fired with `hooks.filter(name, value, ctx)`. Each callback receives the previous callback's return value, and the final value is returned to the caller. Return `undefined` to pass the current value through unchanged.

Errors thrown inside a callback are caught and logged — they do not abort the chain.

### Available Hooks

| Hook | Type | Description |
|------|------|-------------|
| `server.starting` | action | Before server starts |
| `server.started` | action | Server is ready |
| `request.before` | filter | Before route handler; receives and returns `{ req, res }` — return it with `handled: true` to short-circuit |
| `request.after` | action | After route handler |
| `request.error` | action | A handler or middleware threw; fires for every error, with or without a custom `onError` |
| `server.stopping` | action | `app.stop()` was called |
| `content.render` | filter | Transform rendered HTML |
| `media.uploading` | filter | Before an upload is signed |
| `media.uploaded`, `media.deleted` | action | After an upload or a delete |
| `mail.sending`, `mail.sent`, `mail.failed` | | Around `sendMail` |

The `post.*`, `page.*`, `comment.*`, `auth.*`, `admin.*`, `email.*` and
`content.save/delete` constants are deprecated: core never fires them. The CMS
fires its own, and an app should declare its own names.

---

## Updating

Through your package manager, like any other dependency:

```bash
npm install @basicbenframework/core@latest
```

Then redeploy. There is no in-app updater and no self-update command: on any
host that rebuilds from an image — Docker, Fly, Railway, Render, a serverless
platform — a server that rewrote its own files would lose the change on the next
deploy. Your lockfile is the record of which version you run.

---

## Dependencies

BasicBen has **zero runtime dependencies**:

```json
{
  "dependencies": {},
  "peerDependencies": {
    "pg": ">=8",
    "react": ">=18",
    "react-dom": ">=18",
    "vite": ">=7"
  },
  "peerDependenciesMeta": {
    "pg": { "optional": true }
  }
}
```

SQLite uses Node's built-in `node:sqlite` module — no native dependency to
install. `pg` is an optional peer: nothing installs it for you, so a Postgres
app runs `npm install pg` itself.

**Everything is written from scratch:**

- HTTP server (uses node:http)
- CLI argument parsing (Node's `util.parseArgs`, no Commander)
- Router with groups, middleware, named routes
- Validation (no Zod/Joi)
- JWT auth (no jsonwebtoken, uses node:crypto)
- Migrations (no Knex/Sequelize)
- Environment variables (uses Node's built-in --env-file)

---

## Guiding Principles

1. **Write it yourself before adding a dependency** — if it's under 200 lines, own it
2. **Conventions over configuration** — sensible defaults, optional overrides
3. **Error messages are features** — tell you exactly what went wrong and how to fix it
4. **Stay boring** — resist clever abstractions until they're obviously needed

---

## Contributing

BasicBen is early. Contributions, issues, and ideas are welcome.

```bash
git clone https://github.com/BasicBenFramework/core
cd core
npm install
npm run dev
```

Please read `CONTRIBUTING.md` before opening a PR.

---

## Inspiration

BasicBen takes cues from Laravel's developer experience — migrations, controllers, models, and scaffolding commands that feel familiar to PHP developers. If you've used Laravel and wished the JS ecosystem felt that good, this is for you.

---

## License

MIT
