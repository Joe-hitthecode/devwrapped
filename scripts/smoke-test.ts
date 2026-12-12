// Smoke test for the pure helpers. No database, no GitHub, no AI Gateway.
// Run: npm run smoke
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

// Persona derivation (deterministic rules)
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
