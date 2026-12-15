// Smoke test for the pure helpers. No database, no GitHub, no AI Gateway.
// Run: npm run smoke
import { validateAiNarration, type AiNarration } from '../lib/ai.js';
import { resolvePersona } from '../lib/persona.js';
import type { DevProfile } from '../lib/types.js';
import type { Sql } from '../lib/db.js';
import { validateHandle, derivePersona } from '../lib/github.js';
import { generateOwnerToken, hashOwnerToken, verifyOwnerToken } from '../lib/auth.js';
import { buildSeedDevs, isValidCountry } from '../lib/seed-data.js';

let failures = 0;
function check(name: string, ok: boolean): void {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`);
  if (!ok) failures += 1;
}

// Handle validation
check('handle: torvalds is valid', validateHandle('torvalds') === true);
check('handle: yyx990803 is valid', validateHandle('yyx990803') === true);
check('handle: a-b-c is valid', validateHandle('a-b-c') === true);
check('handle: empty is invalid', validateHandle('') === false);
check('handle: 40 chars is invalid', validateHandle('a'.repeat(40)) === false);
check('handle: underscore is invalid', validateHandle('bad_name') === false);
check('handle: space is invalid', validateHandle('bad name') === false);
check('handle: slash is invalid', validateHandle('a/b') === false);

// Fallback persona derivation (deterministic rules)
check(
  'persona: night commits -> Night Owl',
  derivePersona({ nightShare: 0.5, weekendShare: 0.1, burstRatio: 1, busiestDay: 5, weekdayDayShare: 0.2 }) === 'Night Owl',
);
check(
  'persona: weekend heavy -> Weekend Warrior',
  derivePersona({ nightShare: 0.1, weekendShare: 0.5, burstRatio: 1, busiestDay: 5, weekdayDayShare: 0.2 }) === 'Weekend Warrior',
);
check(
  'persona: burst -> Burst Coder',
  derivePersona({ nightShare: 0.1, weekendShare: 0.1, burstRatio: 4, busiestDay: 30, weekdayDayShare: 0.2 }) === 'Burst Coder',
);
check(
  'persona: weekday daytime -> 9-to-5er',
  derivePersona({ nightShare: 0.05, weekendShare: 0.1, burstRatio: 1, busiestDay: 5, weekdayDayShare: 0.8 }) === '9-to-5er',
);
check(
  'persona: even spread -> Steady Machine',
  derivePersona({ nightShare: 0.05, weekendShare: 0.15, burstRatio: 1, busiestDay: 5, weekdayDayShare: 0.4 }) === 'Steady Machine',
);

// Exercise assignment reuse without contacting the gateway or database.
const generated = {
  persona: 'The Release Gardener', personaLine: 'You ship steadily.',
  roasts: { gentle: 'Gentle', honest: 'Honest', savage: 'Savage' }, quest: 'Ship a release.',
};
check('AI: accepts a new title', validateAiNarration(generated)?.persona === generated.persona);
for (const persona of [undefined, '  ', 'x'.repeat(61), '<script>']) {
  check('AI: invalid title rejected', validateAiNarration({ ...generated, persona }) === null);
}
const assignments = new Map<string, AiNarration>();
const sql = (async (_parts: TemplateStringsArray, ...args: unknown[]) => {
  const key = JSON.stringify(args.slice(0, 3));
  if (args.length === 4) assignments.set(key, JSON.parse(String(args[3])));
  return assignments.has(key) ? [{ narration: assignments.get(key) }] : [];
}) as unknown as Sql;
const profile = { developerId: 'dev1', topRepoId: 'repo1' } as DevProfile;
await resolvePersona(sql, profile, 2026, async () => null);
check('AI: failure leaves the assignment open', assignments.size === 0);
await resolvePersona(sql, profile, 2026, async () => generated);
const other = async () => ({ ...generated, persona: 'Another Title' });
await resolvePersona(sql, { ...profile, topRepoId: 'repo2' }, 2026, other);
await resolvePersona(sql, { ...profile, developerId: 'dev2' }, 2026, other);
await resolvePersona(sql, profile, 2027, other);
check('AI: assignments scoped to developer, repo and year', assignments.size === 4);
const restored = await resolvePersona(sql, profile, 2026, async () => {
  throw new Error('Unexpected AI call for a saved persona');
});
check('AI: previous repo restores the original title', restored?.persona === generated.persona);

// Owner token hash round-trip
const token = generateOwnerToken();
const hash = hashOwnerToken(token);
check('token: generated token verifies', verifyOwnerToken(token, hash) === true);
check('token: wrong token fails', verifyOwnerToken('not-the-token', hash) === false);
check('token: hash never equals the token', hash !== token);

// Seed data
const devs = buildSeedDevs();
check('seed: 220 developers', devs.length === 220);
check(
  'seed: handles are unique',
  new Set(devs.map((d) => d.handle)).size === devs.length,
);
check('seed: all countries are valid codes', devs.every((d) => isValidCountry(d.country)));
check('seed: deterministic (same set twice)', JSON.stringify(buildSeedDevs()) === JSON.stringify(devs));
check('country: LR is valid', isValidCountry('LR') === true);
check('country: lr lowercase is valid', isValidCountry('lr') === true);
check('country: XX is invalid', isValidCountry('XX') === false);

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log('\nAll smoke checks passed.');
