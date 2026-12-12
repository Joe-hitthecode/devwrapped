# Dev Wrapped — Backend

Backend only. No frontend lives in this repo. The frontend is a separate
Netlify project and calls this API over HTTPS.

Stack: Netlify Functions v2 (TypeScript, Node 20), Netlify AI Gateway
(Anthropic), Netlify Database (Postgres via `@netlify/neon`), GitHub
GraphQL for real 2026 contribution data.

## Endpoints

Base URL after deploy: `https://<your-backend-site>.netlify.app`

| Method | Path | What it does |
|---|---|---|
| GET | `/api/profile/:handle` | Builds a `DevProfile` from GitHub (2026 contributions + public profile fields). Cached in `wraps` for 6 hours. 404 for an unknown user, 429 when GitHub rate-limits. |
| POST | `/api/narrate` | Body `{handle}`. Returns `{personaLine, roasts:{gentle,honest,savage}, quest}` from the AI Gateway, cached in `wraps.narration`. Falls back to static text if the gateway fails. |
| POST | `/api/wraps` | Body `{handle}`. Publishes the wrap, returns `{ownerToken}` once. The token is the only ownership proof — there is no login. |
| GET | `/api/feed?limit=12` | Latest published wraps as `FeedPerson[]`. Default 12, max 50. |
| GET | `/api/globe` | Globe stats, top 20 countries, all pinned devs, top-50 leaderboard. `Cache-Control: public, max-age=30, stale-while-revalidate=120`. |
| PUT | `/api/globe/entry` | Body `{handle, country}`, header `X-Owner-Token`. Places or moves a globe pin. Returns `{handle, country, rank}`. Commits/repos always come from the stored wrap, never from the client. |
| DELETE | `/api/globe/entry` | Same token check, body `{handle}` (or `?handle=`). Removes the pin. Returns `{removed: true}`. |

Every response carries CORS headers, including errors, plus an OPTIONS
preflight. Allowed origins come from `FRONTEND_ORIGIN` (comma-separated).
When it is unset the prototype answers `*` — set it to the real frontend
origin before going public.

Errors are plain: 400 bad input, 401 missing owner token, 403 wrong owner
token, 404 unknown user or missing wrap, 405 wrong method, 429 GitHub
rate limit, 500/502 upstream failure. If GitHub is down but a stale
cached profile exists, `/api/profile` returns it with `stale: true`.

## Response shapes

`DevProfile` matches the frontend contract in
`~/workspace/dev-wrapped/lib/sample-data.ts`, extended with the public
GitHub profile fields: `avatarUrl`, `bio`, `followers`, `following`,
`publicRepos`. Two fields are honest zeros because GitHub GraphQL does
not expose them without paging every commit: `linesAdded` /
`linesRemoved` and `followersGained`. The frontend should treat 0 as
"not available".

`prs` counts pull requests opened in 2026 and `issuesClosed` counts
issues opened in 2026 (the contributions collection does not separate
merged/closed). Persona is derived deterministically from commit
signals: night share (22:00–05:00 UTC, sampled from the top repo's
commit history), weekend share, burst ratio (busiest day vs median
active day), and weekday daytime share. Rules, in order: Night Owl
(night >= 35%), Weekend Warrior (weekend >= 40%), Burst Coder
(burst >= 3x and busiest day >= 15), 9-to-5er (weekday daytime >= 60%
and weekend <= 20%), otherwise Steady Machine.

## Database

Netlify Database is fully managed Postgres. Creating it in the
dashboard provisions it and sets `NETLIFY_DATABASE_URL` on the site.
Storage is currently free; compute and bandwidth consume credits.

Schema is managed the documented Netlify way, in two layers:

1. **Migrations (primary).** `netlify/database/migrations/` holds
   `0001_create_wraps_globe.sql` and `0002_create_podcast_tables.sql`.
   Netlify applies them automatically just before a production deploy
   is published, and on every deploy preview against that preview's
   own database branch, so the schema can never drift from the code.
   A failed migration blocks the deploy. New schema always goes in a
   new numbered migration file first.
2. **Runtime fallback.** `ensureSchema()` in `lib/db.ts` runs the
   same `CREATE TABLE IF NOT EXISTS` statements at the start of every
   function that touches the database. This covers local dev
   (`netlify dev` does not run deploy-time migrations) and is a
   harmless no-op once the migrations have run.

- `wraps` — one row per handle: full profile JSON, narration JSON,
  commits, repos, published flag, owner hash.
- `globe_entries` — one row per pinned handle: country + owner hash.
- `podcast_messages` — **schema ready, logic coming later.** Stores
  podcast guest/host exchanges (handle, topic 0–4, host byte/nova/pip,
  role guest/host, text) so history persists when the podcast logic
  lands. No endpoint uses it yet.
- `rate_limits` — **schema ready, logic coming later.** Small table for
  the podcast endpoint's per-IP-plus-handle rate limit (10 per minute).
  No endpoint uses it yet.

## Seed data

`scripts/seed.ts` inserts ~220 deterministic sample developers (from
`lib/seed-data.ts`) into `wraps` and `globe_entries` so the globe and
feed have content before any real user publishes. Safe to re-run
(upserts only, same set every time). Sample rows are marked published
with a placeholder owner hash of `seed`.

```bash
# after `netlify link`, with the database created:
NETLIFY_DATABASE_URL=postgres://... npm run seed
```

## Private repos — later, not now

The default path uses the server `GITHUB_TOKEN` and returns **public
data only**. `GET /api/profile/:handle` also accepts an optional
`X-GitHub-Token` header. When present, that token is used for that one
GraphQL call only, so the user's private contributions count. It is
never stored and never logged. The frontend does not send it yet.

The follow-up is GitHub OAuth: the user signs in with GitHub, the
frontend gets a user token, and sends it in that header (or the backend
stores it per user). That is a separate task — no OAuth is built here.

## Environment variables

| Name | Required | What it is |
|---|---|---|
| `GITHUB_TOKEN` | Yes | Fine-grained, read-only personal access token for public data. Add as a secret on Netlify. |
| `OWNER_TOKEN_SALT` | Yes in production | Long random string used when hashing owner tokens. Changing it invalidates every existing token. |
| `NETLIFY_DATABASE_URL` | Yes | Set automatically when you create the Netlify Database. |
| `YEAR` | No | Defaults to `2026`. |
| `FRONTEND_ORIGIN` | No (yes before public) | Comma-separated allowed CORS origins, e.g. `https://devwrapped.netlify.app`. Unset = `*` (prototype only). |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_BASE_URL` | No — injected | Supplied by the Netlify AI Gateway. Never put keys in code. |

## Netlify setup — exact checklist

1. **Create the site.** In the Netlify dashboard: Add new site → Import an
   existing project (or drag-and-drop this folder). This repo has no
   frontend build; `netlify.toml` sets `publish = "public"` and
   `functions = "netlify/functions"`. Build command: none needed
   (leave it empty). If Netlify asks for one, use `npm run build`
   (typecheck only).
2. **Plan + AI Gateway.** The AI Gateway needs a Netlify plan that
   includes it. In the project: Project configuration → AI Gateway →
   confirm it is enabled. The functions use the official Anthropic SDK
   with no key or base URL in code; Netlify injects
   `ANTHROPIC_API_KEY` / `ANTHROPIC_BASE_URL` into functions.
   Confirm the model ID `claude-sonnet-5-5` in the AI Gateway model
   list — if the gateway lists a different ID, update `MODEL` in
   `lib/ai.ts`.
3. **Database.** Project → Database tab → create a Netlify Database
   (or run `npx netlify db init`). This provisions Postgres and sets
   `NETLIFY_DATABASE_URL` on the site. The tables are created by the
   migrations in `netlify/database/migrations/` — Netlify applies them
   automatically just before the production deploy is published, and
   on every deploy preview against its own database branch. No manual
   SQL is needed; `ensureSchema()` in `lib/db.ts` is only the local-dev
   fallback.
4. **Environment variables.** Site settings → Environment variables:
   `GITHUB_TOKEN` (secret, fine-grained read-only PAT for public data),
   `OWNER_TOKEN_SALT` (long random string, keep it safe), `YEAR=2026`
   (optional), `FRONTEND_ORIGIN` (the frontend site's origin).
5. **Deploy.** Deploy the site. Functions appear at
   `https://<site>.netlify.app/api/...`.
6. **Seed (optional but recommended).** Run the seed so the globe and
   feed are not empty before the first real publish:
   `netlify link` once, then `NETLIFY_DATABASE_URL=... npm run seed`
   (or `npx netlify dev -- npm run seed` after linking).
7. **Test.** `curl https://<site>.netlify.app/api/profile/torvalds`
   should return a full `DevProfile`. Then POST `/api/narrate` with
   `{"handle":"torvalds"}`, POST `/api/wraps`, and GET `/api/globe`.
8. **Cost control.** Put a spending cap or alert on AI Gateway usage.
   `/api/narrate` is the only LLM call and its result is cached per
   handle, so cost stays bounded — but the endpoint is public, so the
   cap matters.

## Local development

```bash
npm install
npm run build        # tsc --noEmit
npm run smoke        # pure-helper checks, no DB/GitHub/AI needed
netlify link         # once, so `netlify dev` pulls env vars + database URL
netlify dev          # serves the API locally with env vars
```

Live verification (real GitHub data, real AI Gateway, real database)
can only happen after the Netlify setup above — there are no
credentials in this environment, so nothing here was tested against
live services.

## Files

```
netlify/functions/   profile.ts  narrate.ts  wraps.ts  feed.ts  globe.ts  globe-entry.ts
netlify/database/migrations/  0001_create_wraps_globe.sql  0002_create_podcast_tables.sql
lib/                 db.ts  github.ts  ai.ts  auth.ts  cors.ts  http.ts  types.ts  seed-data.ts
scripts/             seed.ts  smoke-test.ts
public/index.html    placeholder page (API-only site)
netlify.toml         functions dir + publish dir + Node 20
```
