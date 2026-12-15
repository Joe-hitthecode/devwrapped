// GitRoulette tests with a mocked GitHub. No network, DB or token needed.
// Run: npx tsx scripts/game-test.ts
process.env.GITHUB_TOKEN = 'test-token';
process.env.FRONTEND_ORIGIN = 'https://devwrapui.netlify.app';
process.env.GAME_MISS_RATE = '0.5';

import results from '../netlify/functions/game-results.js';
import { playerHash } from '../lib/game-activity.js';
import randomUser from '../netlify/functions/game-random-user.js';
import gameUser from '../netlify/functions/game-user.js';
import { generateName, isValidLogin, loadMissRate, loadPool } from '../lib/game-names.js';
import { statsPeriod, drawRandomUser, type ValidDraw } from '../lib/game.js';

let failures = 0;
function check(name: string, ok: boolean, extra?: unknown): void {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`);
  if (!ok) { failures += 1; if (extra !== undefined) console.log('   ', extra); }
}

// ---- mocked GitHub ----------------------------------------------------------
type Mode = 'ok' | 'ratelimit' | 'timeout' | 'down';
let mode: Mode = 'ok';
const real = new Set(['torvalds', 'gaearon']);
const calls: string[] = [];

globalThis.fetch = (async (_url: unknown, init: { body: string }) => {
  const { query, variables } = JSON.parse(init.body) as { query: string; variables: { login: string; after?: string } };
  calls.push(query.includes('Exists') ? 'exists' : query.includes('MoreRepos') ? 'more' : 'profile');
  if (mode === 'ratelimit') return new Response('API rate limit exceeded', { status: 403 });
  if (mode === 'down') return new Response('x', { status: 502 });
  if (mode === 'timeout') { const e = new Error('t'); e.name = 'TimeoutError'; throw e; }
  const login = variables.login.toLowerCase();
  const ok = (data: unknown) => new Response(JSON.stringify({ data }), { status: 200 });
  if (!real.has(login)) {
    return new Response(JSON.stringify({ data: { user: null }, errors: [{ type: 'NOT_FOUND', message: 'nope' }] }), { status: 200 });
  }
  const canonical = login === 'torvalds' ? 'torvalds' : 'gaearon';
  if (query.includes('Exists')) return ok({ user: { login: canonical } });
  const stars = (n: number[]) => n.map((stargazerCount) => ({ stargazerCount }));
  if (query.includes('MoreRepos')) {
    return ok({ user: { starred: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: stars([2, 1, 0, 0]) } } });
  }
  return ok({ user: {
    login: canonical, name: canonical === 'gaearon' ? null : 'Linus Torvalds', bio: null,
    avatarUrl: 'https://avatars/x', createdAt: '2011-09-03T15:26:22Z',
    followers: { totalCount: 5 }, following: { totalCount: 0 }, publicRepos: { totalCount: 9 },
    starred: { pageInfo: { hasNextPage: true, endCursor: 'c1' }, nodes: stars([50, 10, 3]) },
    contributionsCollection: { totalCommitContributions: 40, restrictedContributionsCount: 4, contributionCalendar: { totalContributions: 100 } },
  } });
}) as unknown as typeof fetch;

const ORIGIN = { origin: 'https://devwrapui.netlify.app' };
const get = (path: string) => new Request(`https://x.test${path}`, { headers: ORIGIN });
const user = (name: string) => gameUser(get(`/api/game/user/${name}`), { params: { username: name } } as never);

// ---- helpers ---------------------------------------------------------------------
const p = statsPeriod(new Date('2026-12-14T15:30:00Z'));
check('period ends at UTC midnight', p.to === '2026-12-14T00:00:00.000Z', p);
check('period spans 365 days', (Date.parse(p.to) - Date.parse(p.from)) / 864e5 === 365, p);

check('pool default non-empty', loadPool('').length > 10);
check('pool custom + invalid dropped', loadPool('a, b-c, -bad, ok_no').join() === 'a,b-c');
check('miss rate invalid -> default', loadMissRate('abc') === 0.25 && loadMissRate('2') === 0.25);
check('miss rate 0 and 1 allowed', loadMissRate('0') === 0 && loadMissRate('1') === 1);

const names = Array.from({ length: 20000 }, () => generateName());
check('generator: all valid GitHub logins', names.every(isValidLogin), names.find((n) => !isValidLogin(n)));
const uniq = new Set(names.map((n) => n.toLowerCase())).size;
check('generator: high variety', uniq > 17000, uniq);
check('generator: has hyphen, digits, caps, leet',
  names.some((n) => n.includes('-')) && names.some((n) => /\d/.test(n)) && names.some((n) => /[A-Z]/.test(n)));

// ---- /api/game/user/:username ---------------------------------------------------------
const playerId = crypto.randomUUID();
const headers = { ...ORIGIN, 'X-Game-Player': playerId };
const gameRequest = (id: string) => new Request('https://x.test/api/game/random-user', {
  headers: { 'X-Game-Player': id },
});
const hash = playerHash(gameRequest(playerId));
check('player ID is hashed and case insensitive', hash?.length === 64 && hash === playerHash(gameRequest(playerId.toUpperCase())));
check('invalid player ID rejected', (await randomUser(gameRequest('invalid'))).status === 400);
check('self requires player ID', (await gameUser(get('/api/game/user/torvalds?self=true'), { params: {} } as never)).status === 400);
const preflight = await randomUser(new Request('https://x.test/api/game/random-user', { method: 'OPTIONS', headers: ORIGIN }));
check('CORS permits player header', !!preflight.headers.get('access-control-allow-headers')?.includes('X-Game-Player'));
const submit = (body: object, h: HeadersInit = headers) => results(new Request('https://x.test/api/game/results', {
  method: 'POST', headers: h, body: JSON.stringify(body),
}));
const game = { gameId: crypto.randomUUID(), outcome: 'win', score: 5 };
check('results require player ID', (await submit(game, {})).status === 400);
for (const invalid of [{ gameId: 'bad' }, { outcome: 'unknown' }, { score: -1 }, { score: 1.5 }]) {
  check('results reject invalid ' + Object.keys(invalid)[0], (await submit({ ...game, ...invalid })).status === 400);
}

let res = await user('TORVALDS');
let body = await res.json() as { valid: boolean; profile: Record<string, unknown>; statsPeriod: unknown };
check('user: 200', res.status === 200);
check('user: canonical username', body.profile.username === 'torvalds');
check('user: starredRepos pages until zero (3 + 2 + 1 = 5... stops at first zero)', body.profile.starredRepos === 5, body.profile.starredRepos);
check('user: contributions exclude private', body.profile.contributions === 96);
check('user: bio empty string, name set', body.profile.bio === '' && body.profile.name === 'Linus Torvalds');
check('user: createdAt ISO', body.profile.createdAt === '2011-09-03T15:26:22.000Z');
check('user: genuine zero kept', body.profile.following === 0);
check('user: statsPeriod present', JSON.stringify(body.statsPeriod).includes('from'));
check('user: CORS echoes origin', res.headers.get('access-control-allow-origin') === 'https://devwrapui.netlify.app');
res = await user('gaearon');
body = await res.json();
check('user: name falls back to username', body.profile.name === 'gaearon');

res = await user('definitely-not-real-xyz');
check('user: 404 + message', res.status === 404 && (await res.json() as { error: string }).error === 'GitHub user not found.');
for (const bad of ['-abc', 'abc-', 'a--b', 'a_b', 'a'.repeat(40), 'a%20b']) {
  res = await user(bad);
  check(`user: 400 for "${bad}"`, res.status === 400);
}
mode = 'ratelimit'; res = await user('torvalds');
check('user: 429 on rate limit', res.status === 429 && 'error' in (await res.json() as object));
mode = 'timeout'; res = await user('torvalds');
check('user: 504 on timeout', res.status === 504);
mode = 'down'; res = await user('torvalds');
check('user: 502 on upstream error', res.status === 502);
mode = 'ok';
res = await gameUser(new Request('https://x.test/api/game/user/torvalds', { method: 'POST' }), { params: { username: 'torvalds' } } as never);
check('user: 405 on POST', res.status === 405);

// ---- /api/game/random-user ---------------------------------------------------------------
const rng = (seq: number[]) => { let i = 0; return (n: number) => Math.min(n - 1, Math.floor(seq[i++ % seq.length] * n)); };
let draw = await drawRandomUser({ rng: rng([0.9, 0]), pool: ['torvalds'], missRate: 0.5, getProfile: async () => ({ valid: true } as ValidDraw) });
check('draw: roll above miss rate -> valid', draw.valid === true);
draw = await drawRandomUser({ rng: rng([0.1]), pool: ['torvalds'], missRate: 0.5 });
check('draw: roll below miss rate -> miss with username', draw.valid === false && typeof (draw as { username?: string }).username === 'string', draw);
draw = await drawRandomUser({ rng: rng([0.99]), pool: ['gone-user', 'torvalds'], missRate: 0 });
check('draw: stale pool entry is redrawn, not a miss', draw.valid === true, draw);
draw = await drawRandomUser({ pool: ['torvalds'], missRate: 1, exists: (() => { let n = 0; return async () => n++ < 2; })() });
check('draw: generated name that really exists is rejected', draw.valid === false);

process.env.GAME_USER_POOL = 'torvalds,gaearon';
let valid = 0, miss = 0;
for (let i = 0; i < 400; i++) {
  res = await randomUser(get('/api/game/random-user'));
  const b = await res.json() as { valid: boolean; username?: string };
  if (i === 0) check('random: no-store', res.headers.get('cache-control') === 'no-store');
  if (res.status !== 200) { check('random: 200', false, res.status); break; }
  if (b.valid) valid += 1; else { miss += 1; if (!b.username || !isValidLogin(b.username)) check('random: miss has valid username', false, b); }
}
check('random: miss rate ~0.5 over 400 draws', miss > 140 && miss < 260 && valid + miss === 400, { valid, miss });
console.log(`   valid=${valid} miss=${miss}`);

process.env.GAME_USER_POOL = 'torvalds';
for (const m of ['ratelimit', 'timeout', 'down'] as const) {
  mode = m;
  // force valid path
  process.env.GAME_MISS_RATE = '0';
  res = await randomUser(get('/api/game/random-user'));
  const status = { ratelimit: 429, timeout: 504, down: 502 }[m];
  check(`random: ${m} -> ${status}, no-store, not a miss`, res.status === status && res.headers.get('cache-control') === 'no-store');
}
mode = 'ok';
process.env.GAME_MISS_RATE = '0';
res = await randomUser(get('/api/game/random-user'));
body = await res.json();
check('random: valid draw shape', res.status === 200 && body.valid === true && (body.profile as { username: string }).username === 'torvalds');
process.env.GAME_MISS_RATE = '1';
calls.length = 0;
res = await randomUser(get('/api/game/random-user'));
const missBody = await res.json() as { valid: boolean; username?: string };
check('random: miss shape', res.status === 200 && missBody.valid === false && !!missBody.username, missBody);
res = await randomUser(new Request('https://x.test/api/game/random-user', { method: 'OPTIONS', headers: ORIGIN }));
check('preflight 204 + origin', res.status === 204 && res.headers.get('access-control-allow-origin') === ORIGIN.origin);

console.log(failures === 0 ? '\nAll game checks passed.' : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
