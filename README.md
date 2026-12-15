# Dev Wrapped — Backend

Backend only. No frontend lives in this repo. The frontend is a separate
Netlify project and calls this API over HTTPS.

Stack: Netlify Functions v2 (TypeScript, Node 22), Netlify AI Gateway
(Anthropic), Netlify Database (Postgres via `@netlify/database`), GitHub
GraphQL for real 2026 contribution data.

## Endpoints

Base URL after deploy: `https://<your-backend-site>.netlify.app`

| Method | Path | What it does |
|---|---|---|
| GET | `/api/top-language?limit=5` | Most common top language across published wraps (`wraps.profile.topLang`). Returns `{topLanguage, languages:[{language,devs}], totalDevs}`; `topLanguage` is `null` when no wraps are published. Limit 1-25, default 5. Cached 30s. |
| GET | `/api/game/random-user` | GitRoulette draw, `Cache-Control: no-store`. `{valid:true, profile, statsPeriod}` or `{valid:false, username}`. GitHub failures are 429/502/504, never a miss. |
| GET | `/api/game/user/:username` | GitRoulette profile by login (case-insensitive, returns canonical login). 400 malformed, 404 `{error:"GitHub user not found."}`, 429, 502, 504. Cached per login in `game_profiles` for 6h and for the current stats period. |
| POST | `/api/game/results` | Requires `X-Game-Player`. Accepts `{gameId, outcome, score}`. Returns 201 on first insert or 200 for a duplicate. |
| GET | `/api/profile/:handle` | Builds a `DevProfile` from GitHub (2026 contributions + public profile fields). Includes the AI persona and narration. Cached in `wraps` for 6 hours. 404 for an unknown user, 429 when GitHub rate-limits. |
| POST | `/api/narrate` | Body `{handle}`. Returns `{persona, personaLine, roasts:{gentle,honest,savage}, quest, aiGenerated}`. Retries AI after a temporary fallback. For legacy profiles, GET the profile first. |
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

Netlify provisions Postgres when this project deploys on a credit-based
plan. It supplies the database connection to the functions for the current
deploy. Browse the tables under **Data & Storage → Database → View/edit**
in the Netlify project.

`netlify/database/migrations/` holds the schema. Netlify applies pending
migrations before publishing production deploys and on each deploy
preview's database branch. Add schema changes as new numbered migrations.

- `wraps` — one row per handle: full profile JSON, narration JSON,
  commits, repos, published flag, owner hash.
- `repo_personas` stores the first successful AI persona and narration per GitHub user ID, top repository ID and wrap year. An empty repository ID groups profiles without a top repo. Returning to a previous top repo restores its original text, including any numbers quoted at generation time.
- `globe_entries` — one row per pinned handle: country + owner hash.
- `game_profiles` — GitRoulette profile cache, one row per lowercased login.

- `game_players` stores one row per hashed browser ID, the latest self-declared GitHub username and first/last activity timestamps.
- `game_lookups` records successful profile requests (including cache hits) and random misses. The source is `search`, `self` or `random`. Unknown manual searches and upstream errors are excluded. Logging is best effort during database outages.
- `game_results` stores the first submitted outcome and score per browser and game ID.
- `game_player_stats` is a view of games played, wins, losses, current and best win streaks, high score and last game time. Results are client-reported and unsuitable for a verified leaderboard.

### GitRoulette frontend integration

Existing clients can continue using both GET endpoints. They log anonymous searches and draws. Historical cache rows have no reliable source and are left unchanged.

1. Generate a UUID v4 with `crypto.randomUUID()` once per browser profile and persist it in local storage. Send it in `X-Game-Player` on game requests. Only the hash is stored. Clearing storage creates a new player. Shared browsers can represent multiple people.
2. Use `GET /api/game/user/alice?self=true` only when the player explicitly identifies the account as theirs. This requires the header and does not verify GitHub ownership. Use the plain URL for any other search. Random draws use `GET /api/game/random-user`.
3. For each completed game send `POST /api/game/results` with the header, JSON content type and a body such as `{"gameId":"fbb5c26a-e456-42c6-86ab-e65db8bb9001","outcome":"win","score":42}`. Use a new UUID v4 per game and reuse it on retries. Outcomes are `win` or `loss`. Scores are integers from 0 through 2147483647. A duplicate returns `{"recorded":false}` and leaves the first result intact.

The AI podcast feature was cancelled. Migration 0004 drops the unused
`podcast_messages` and `rate_limits` tables.

## Seed data

`scripts/seed.ts` inserts ~220 deterministic sample developers (from
`lib/seed-data.ts`) into `wraps` and `globe_entries` so the globe and
feed have content before any real user publishes. Safe to re-run
(upserts only, same set every time). Sample rows are marked published
with a placeholder owner hash of `seed`.

After migrations have run, copy the target branch's connection string
from **Data & Storage → Database**. Set `NETLIFY_DB_URL` in your local
environment and run `npm run seed`. The script writes to the branch in
that connection string.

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
| `NETLIFY_DB_URL` | Injected | Netlify provides this to deployed functions. Set it locally when running the standalone seed script. |
| `GAME_USER_POOL` | No | Comma-separated real GitHub logins for valid GitRoulette draws. Default: built-in list of ~50 well-known accounts. |
| `GAME_MISS_RATE` | No | Chance (0-1) of an intentional miss. Default `0.25`. Misses use a generated, plausible username that is checked to be unclaimed. |
| `GITHUB_TIMEOUT_MS` | No | GitHub request timeout. Default `8000`. |
| `YEAR` | No | Defaults to `2026`. |
| `FRONTEND_ORIGIN` | No (yes before public) | Comma-separated allowed CORS origins, e.g. `https://devwrapped.netlify.app`. Unset = `*` (prototype only). |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_BASE_URL` | No — injected | Supplied by the Netlify AI Gateway. Never put keys in code. |

## Netlify setup — exact checklist

1. **Create the site.** In the Netlify dashboard: Add new site → Import an
   existing project. This repo has no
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
3. **Database.** On a credit-based plan, the next deploy provisions
   Netlify Database and applies the migrations automatically.
4. **Environment variables.** Site settings → Environment variables:
   `GITHUB_TOKEN` (secret, fine-grained read-only PAT for public data),
   `OWNER_TOKEN_SALT` (long random string, keep it safe), `YEAR=2026`
   (optional), `FRONTEND_ORIGIN` (the frontend site's origin).
5. **Deploy.** Deploy the site. Functions appear at
   `https://<site>.netlify.app/api/...`.
6. **Seed (optional but recommended).** Run the seed so the globe and
   feed are not empty before the first real publish:
   follow the seed steps above for the target database branch.
7. **Test.** `GET /api/feed` returns `[]` on a fresh, unseeded database.
   `curl https://<site>.netlify.app/api/profile/torvalds`
   should return a full `DevProfile`. Then POST `/api/narrate` with
   `{"handle":"torvalds"}`, POST `/api/wraps`, and GET `/api/globe`.
8. **Cost control.** Put a spending cap or alert on AI Gateway usage.
   Public profile requests can trigger AI generation. When the gateway fails,
   the profile uses temporary rule-based text with `aiGenerated: false`.
   POST `/api/narrate` to retry or wait for the profile cache to expire.

## Local development

```bash
npm install
npm run build        # tsc --noEmit
npm run smoke        # pure-helper checks, no DB/GitHub/AI needed
netlify link         # link to the backend project to load its environment variables
netlify dev          # starts the API and a local database
```

With `netlify dev` running, run `netlify database migrations apply` in a
second terminal before calling the API.

Live verification (real GitHub data, real AI Gateway, real database)
can only happen after the Netlify setup above — there are no
credentials in this environment, so nothing here was tested against
live services.

## Files

```
netlify/functions/   profile.ts  narrate.ts  wraps.ts  feed.ts  globe.ts  globe-entry.ts
netlify/database/migrations/  0001 … 0004 (0002 podcast tables, dropped by 0004)
lib/                 db.ts  github.ts  ai.ts  auth.ts  cors.ts  http.ts  types.ts  seed-data.ts
scripts/             seed.ts  smoke-test.ts
public/index.html    placeholder page (API-only site)
netlify.toml         functions dir + publish dir + Node 22
```
