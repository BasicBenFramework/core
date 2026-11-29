# Testing BasicBen

## Quick Start

```bash
# Run all tests
npm test

# Run tests for a specific module
npm run test:db
npm run test:validation
npm run test:auth
npm run test:server
npm run test:cli
npm run test:scaffolding

# The scaffolder (create/) produces a usable project. Downloads the CMS, so
# it needs network access.
npm run check:scaffolder
```

---

## Type Declarations

The package ships TypeScript declarations in `types/`, generated from the JSDoc
on the source rather than hand-written, so there is one place to be wrong:

```bash
npm run build:types
```

`types/` is committed, because publishing runs no build step. **Run this and
commit the result whenever you change an exported signature or its JSDoc** — the
declarations are what a TypeScript app sees, and stale ones describe the
previous version while typechecking perfectly happily.

The TypeScript smoke test guards both halves of this:

- a scaffolded app must reach zero `tsc --noEmit` errors
- the tarball must actually carry `types/`
- regenerating must reproduce what is committed

That last check needs the framework's own `tsc`, so run `npm ci` first if you
have not installed dev dependencies.

Without declarations every framework import is an implicit `any`, which is
invisible to every other check here — the app builds, boots and passes its
tests while the template's main promise quietly does not hold.

---

## Test Modules

### Database (`src/db/`)

```bash
npm run test:db
```

Tests for:
- SQLite adapter
- PostgreSQL adapter (pool options only; no server in CI)
- Turso adapter, against a local server that speaks Hrana 3
- QueryBuilder (fluent API)
- Grammar (SQL escaping/validation)
- Seeder

### Validation (`src/validation/`)

```bash
npm run test:validation
```

Tests for:
- Core `validate()` function
- Built-in rules (required, email, min, max, etc.)
- Custom rules
- Database rules (unique, exists)

### Auth (`src/auth/`)

```bash
npm run test:auth
```

Tests for:
- JWT signing and verification
- Password hashing
- Roles and capabilities, API tokens, short-lived tokens, TOTP, passkeys
- Sealing (`seal` / `open`)

### Server (`src/server/`)

```bash
npm run test:server
```

Tests for:
- Router and the app's route table
- File-based routing
- Middleware (body parser, CORS, static files, security headers, rate limits)

### CLI (`src/cli/`)

```bash
npm run test:cli
```

Tests for:
- Argument parser
- Command dispatch

### Scaffolding (`src/scaffolding/`)

```bash
npm run test:scaffolding
```

Tests for:
- File generation from stubs
- Name transformations

### End to end

The end-to-end smoke test (pack, scaffold, build, boot and typecheck a real
site, on SQLite or Postgres) lives in the CMS repository,
[BasicBenFramework/basicben](https://github.com/BasicBenFramework/basicben),
as `scripts/smoke-test.sh`, beside the CMS it drives.

---

## Running Tests

### All tests

```bash
npm test
```

### With verbose output

```bash
node --test --test-reporter spec src/**/*.test.js
```

### Specific test file

```bash
node --test src/db/QueryBuilder.test.js
```

### With coverage

```bash
node --test --experimental-test-coverage src/**/*.test.js
```

---

## Database Adapter Tests

Adapter tests are skipped unless the database is configured:

| Adapter | Environment Variables |
|---------|----------------------|
| SQLite | None — uses a temp file |
| Turso | None — the suite starts its own Hrana server |
| PostgreSQL | `DATABASE_URL`, for the tests that need a live server |

The Turso suite does not need a Turso account. It runs a local HTTP server
speaking Hrana 3 backed by `node:sqlite`, so the wire format — integers and
rowids as strings, blobs as base64, batons threading a transaction — is
exercised for real rather than mocked.

To additionally run against a genuine Turso database, set both variables and the
live suite stops skipping:

```bash
export TURSO_URL=libsql://your-db.turso.io
export TURSO_AUTH_TOKEN=your-token

npm run test:db
```

---

## Writing Tests

Tests use Node's built-in test runner:

```javascript
import { test, describe, before, after } from 'node:test'
import assert from 'node:assert'

describe('MyModule', () => {
  test('does something', async () => {
    const result = await myFunction()
    assert.strictEqual(result, expected)
  })
})
```

### Test file naming

- Place tests next to source files: `module.js` → `module.test.js`
- Or in a `__tests__/` directory

### Async tests

```javascript
test('async operation', async () => {
  const result = await asyncFunction()
  assert.ok(result)
})
```

### Skipping tests

```javascript
describe('Feature', { skip: !featureAvailable }, () => {
  // Tests only run if featureAvailable is true
})
```
