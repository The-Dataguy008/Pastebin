# Pastebin-Lite

A small Pastebin-style app. Create a text paste, get a shareable link, view it. Pastes can expire after a time limit (TTL), after a number of views, or after whichever comes first.

Built with Next.js (App Router, TypeScript), deployed on Vercel, with data stored in Neon Postgres.

## Running locally

Requirements: Node.js 22.6 or newer, and a Postgres database reachable through Neon (the free tier is enough).

```bash
git clone https://github.com/The-Dataguy008/Pastebin.git
cd https://github.com/The-Dataguy008/Pastebin.git
npm install
```

Create `.env.local` in the project root. It is gitignored; never commit it.

```
DATABASE_URL=postgresql://<user>:<password>@<host>/<db>?sslmode=require
# Optional: enables the x-test-now-ms header for deterministic expiry testing
TEST_MODE=1
```

Then:

```bash
npm run dev      # creates the table if needed, then starts the dev server
npm run build    # creates the table if needed, then builds for production
npm start        # serves the production build
npm test         # unit tests (validation, form logic, HTML escaping)
```

Open the address printed by `npm run dev`.

No manual migration step is needed. `scripts/migrate.mjs` runs automatically as part of `dev` and `build`, and it is idempotent (`CREATE TABLE IF NOT EXISTS`), so every Vercel deploy sets up the schema on its own.

## Persistence

**Neon Postgres**, accessed with `@neondatabase/serverless` over HTTP.

- Serverless functions keep no memory between requests, so in-memory storage would lose pastes. Postgres is durable.
- The HTTP driver sends each query as a single stateless request. There is no connection pool to exhaust and no client object kept alive across invocations.
- Postgres gives a single-statement atomic check-and-increment for view limits (below). Without it, enforcing view limits under concurrent requests would need locking in application code.

Schema (one table):

| column | type | notes |
|---|---|---|
| `id` | `TEXT` PK | nanoid, 21 URL-safe chars |
| `content` | `TEXT` | stored exactly as received |
| `created_at_ms` | `BIGINT` | epoch milliseconds |
| `expires_at_ms` | `BIGINT` NULL | `NULL` = no TTL |
| `max_views` | `INTEGER` NULL | `NULL` = unlimited |
| `view_count` | `INTEGER` | `CHECK (view_count <= max_views)` |

## API

| Route | Behavior |
|---|---|
| `GET /api/healthz` | `200 {"ok": true}` when the DB is reachable, `200 {"ok": false}` when not (3 s timeout) |
| `POST /api/pastes` | Body `{content, ttl_seconds?, max_views?}` → `201 {id, url}`; invalid input → `4xx {error}` |
| `GET /api/pastes/:id` | `200 {content, remaining_views, expires_at}`; counts one view; unavailable → `404 {error}` |
| `GET /p/:id` | HTML page with the content; counts one view; unavailable → `404` HTML page |
| `GET /` | Form for creating a paste |

## Design decisions

### View limits are enforced atomically

Checking availability and counting the view happen in **one** SQL statement:

```sql
UPDATE pastes SET view_count = view_count + 1
WHERE id = $1
  AND (expires_at_ms IS NULL OR expires_at_ms > $now)
  AND (max_views     IS NULL OR view_count < max_views)
RETURNING content, expires_at_ms, max_views, view_count;
```

If no row comes back, the paste is unavailable. With separate read-then-write steps, two concurrent requests could both read "1 view left" and both serve the paste. Here, the UPDATE row-locks the paste. A concurrent UPDATE on the same row waits for the first to commit, then re-checks the WHERE clause against the new row. (Postgres calls this the EvalPlanQual recheck; it applies at the default READ COMMITTED level.) The loser fails `view_count < max_views` and gets a 404. A CHECK constraint on `view_count <= max_views` stops the database from ever storing a negative remaining count.

Tested against Postgres 16: 50 concurrent fetches of the same paste, 20 trials each for `max_views` of 1, 2 and 5. Every trial served exactly `max_views` requests.

### Time is decided by the app, never the database

When `TEST_MODE=1`, the `x-test-now-ms` header is "now"; otherwise `Date.now()` is. That value is used both to compute `expires_at` at creation and to check expiry at read time, and it's passed into SQL as a parameter. The database's `now()` is never used. Times are stored as integer milliseconds (`BIGINT`), not `timestamptz`, so there are no time zones, no float rounding, and no clock skew between the app and the DB.

- A paste is available while `now < expires_at`. At exactly `expires_at`, it's expired.
- A malformed `x-test-now-ms` falls back to real time, the same as a missing header.

### All unavailable cases look the same

A missing, expired or used-up paste returns the same `404`. The client can't tell which case it was, and nothing else needs to distinguish them.

### Input validation

- `content` must be a string that isn't empty or whitespace-only. It is stored and returned unchanged: no trimming, no newline changes.
- Some JSON strings that aren't storable text are rejected with `400` instead of failing with a `500`: NUL characters (Postgres `TEXT` can't hold them) and lone UTF-16 surrogates (not valid Unicode).
- Content is capped at 1 MB and returns a JSON `413`. The cap sits below Vercel's own 4.5 MB request limit, so the app answers with JSON before the platform answers with its own error.
- `ttl_seconds` and `max_views` must be JSON integers ≥ 1, with upper bounds so they can't overflow `INTEGER` or the expiry arithmetic. `"5"`, `1.5`, `true`, `0` and `-1` are rejected. `null` is treated the same as omitting the field.
- Bodies that are malformed JSON, or valid JSON that isn't an object (`null`, `[]`, `"x"`), return `400` with a JSON error. Every error response, including unexpected server errors, is JSON.

### HTML rendering is safe and faithful

`/p/:id` is a route handler that builds its HTML by hand, rather than a React page:

- **One view per request.** No metadata function or prefetch can trigger a second view count.
- **A dependable `404` status.** With a streamed page, a not-found error can arrive after a `200` has already been sent.
- **Only `& < >` are escaped**, which is all that's needed to prevent markup in a text node. Quotes and apostrophes appear verbatim.
- **A strict `Content-Security-Policy`** (`default-src 'none'`) blocks scripts even if escaping ever failed.
- **A newline goes right after `<pre>`.** Browsers drop the first newline after `<pre>`, so this keeps a paste's own leading newline.

### HTML views count toward `max_views`

Otherwise, opening the link in a browser would bypass the limit. The trade-off: link-preview bots (Slack, WhatsApp) that fetch with `GET` also use up a view. `HEAD` requests are answered with `405` so they don't (Next.js otherwise answers `HEAD` by running `GET`). The link on the create page is a plain `<a>` with no prefetching.

### Paste URLs come from the request

The shareable URL is built from `x-forwarded-host`/`host` and `x-forwarded-proto`, so it's correct on any domain (preview deployments, custom domains, local dev) with no hardcoded base URL.

### No global mutable state

No module-level DB client, cache or "initialized" flag. Every request reads its config and builds what it needs, so behavior doesn't depend on which serverless instance handles a request. Schema setup happens at build time, not lazily at runtime.

### Responses are never cached

Every API and paste response sends `Cache-Control: no-store`, and the routes are marked dynamic. A cached `GET` would be served without reaching the view counter.

## Project structure

```
app/
  page.tsx                  create form
  api/healthz/route.ts
  api/pastes/route.ts       POST
  api/pastes/[id]/route.ts  GET
  p/[id]/route.ts           HTML view
lib/
  db.ts         queries (insert, atomic consume, ping)
  validate.ts   request validation
  time.ts       "now", including x-test-now-ms
  http.ts       JSON responses, origin, id check
  html.ts       escaping + page templates
  form.ts       form → request body
scripts/
  migrate.mjs   idempotent schema setup (runs in dev/build)
test/           node:test unit tests
```