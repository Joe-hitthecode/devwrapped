// GitRoulette username sources.
//
// Valid draws come from a configurable pool of real accounts. Intentional
// misses come from a generator that imitates the ways people actually pick
// GitHub logins, so a miss looks like a plausible name rather than noise.
import { randomInt } from 'node:crypto';

/** GitHub login rules: 1-39 chars, alphanumeric or single hyphens, never at either end. */
export const GITHUB_LOGIN_RE = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/;

export function isValidLogin(name: string): boolean {
  return GITHUB_LOGIN_RE.test(name);
}

export type Rng = (maxExclusive: number) => number;
const defaultRng: Rng = (n) => randomInt(n);

// ---------------------------------------------------------------------------
// Real-account pool
// ---------------------------------------------------------------------------

// Long-standing, widely known accounts. Override with GAME_USER_POOL.
export const DEFAULT_POOL = [
  'torvalds', 'gaearon', 'sindresorhus', 'tj', 'addyosmani', 'yyx990803',
  'kentcdodds', 'mojombo', 'defunkt', 'wycats', 'jeresig', 'paulirish',
  'mrdoob', 'fabpot', 'taylorotwell', 'antirez', 'gvanrossum', 'bradfitz',
  'spf13', 'mitchellh', 'kelseyhightower', 'jessfraz', 'shanselman',
  'getify', 'nzakas', 'rauchg', 'tpope', 'junegunn', 'visionmedia',
  'dhh', 'jashkenas', 'fat', 'mdo', 'ThePrimeagen', 'bnoordhuis',
  'sebmarkbage', 'acdlite', 'ruanyf', 'karpathy', 'JakeWharton',
  'matz', 'rwaldron', 'cpojer', 'substack', 'feross', 'evanw',
  'ljharb', 'Rich-Harris', 'developit', 'trekhleb',
];

/** Pool from GAME_USER_POOL (comma or whitespace separated); invalid entries are dropped. */
export function loadPool(raw = process.env.GAME_USER_POOL): string[] {
  const parsed = (raw ?? '')
    .split(/[\s,]+/)
    .map((s) => s.trim().replace(/^@/, ''))
    .filter(isValidLogin);
  return parsed.length > 0 ? [...new Set(parsed)] : DEFAULT_POOL;
}

/** Miss rate from GAME_MISS_RATE (0..1). Invalid values fall back to 0.25. */
export function loadMissRate(raw = process.env.GAME_MISS_RATE): number {
  if (raw === undefined || raw.trim() === '') return 0.25;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 && n <= 1 ? n : 0.25;
}

// ---------------------------------------------------------------------------
// Plausible-name generator
// ---------------------------------------------------------------------------

const FIRST = [
  'james', 'john', 'robert', 'michael', 'david', 'daniel', 'chris', 'alex', 'sam', 'ben',
  'tom', 'joe', 'matt', 'nick', 'kevin', 'brian', 'jason', 'ryan', 'eric', 'adam',
  'emma', 'olivia', 'sophia', 'mia', 'anna', 'laura', 'sarah', 'julia', 'lisa', 'maria',
  'wei', 'li', 'jun', 'yuki', 'hiro', 'kenji', 'akira', 'min', 'jiho', 'seung',
  'arjun', 'rahul', 'priya', 'amit', 'neha', 'raj', 'vikram', 'ananya', 'sanjay', 'ravi',
  'mohamed', 'ahmed', 'omar', 'fatima', 'yusuf', 'ali', 'hassan', 'leila', 'karim', 'nour',
  'carlos', 'juan', 'diego', 'luis', 'sofia', 'camila', 'mateo', 'pablo', 'andres', 'lucia',
  'pierre', 'jean', 'luca', 'marco', 'giulia', 'hans', 'lukas', 'felix', 'jan', 'anton',
  'ivan', 'dmitry', 'sergey', 'olga', 'natasha', 'pavel', 'oleg', 'kasia', 'piotr', 'jakub',
  'chinedu', 'amara', 'kwame', 'thabo', 'zainab', 'tunde', 'wanjiru', 'emeka', 'ife', 'sipho',
];

const LAST = [
  'smith', 'johnson', 'williams', 'brown', 'jones', 'miller', 'davis', 'wilson', 'taylor', 'clark',
  'wang', 'zhang', 'chen', 'liu', 'yang', 'huang', 'zhao', 'wu', 'zhou', 'xu',
  'tanaka', 'suzuki', 'sato', 'kim', 'park', 'lee', 'choi', 'nguyen', 'tran', 'pham',
  'patel', 'sharma', 'singh', 'kumar', 'gupta', 'reddy', 'iyer', 'khan', 'ali', 'hussain',
  'garcia', 'martinez', 'rodriguez', 'lopez', 'hernandez', 'silva', 'santos', 'costa', 'ferreira', 'oliveira',
  'mueller', 'schmidt', 'schneider', 'fischer', 'weber', 'rossi', 'russo', 'bianchi', 'dubois', 'moreau',
  'ivanov', 'petrov', 'smirnov', 'kowalski', 'nowak', 'novak', 'andersson', 'johansson', 'nielsen', 'hansen',
  'okafor', 'adeyemi', 'mensah', 'dlamini', 'abdi', 'haddad', 'nasser', 'cohen', 'levy', 'oconnor',
];

const WORD_A = [
  'code', 'dev', 'byte', 'bit', 'pixel', 'cyber', 'data', 'net', 'cloud', 'rusty',
  'lazy', 'sleepy', 'quick', 'silent', 'cosmic', 'neon', 'retro', 'turbo', 'hyper', 'null',
  'void', 'async', 'stack', 'heap', 'kernel', 'binary', 'quantum', 'lunar', 'solar', 'arctic',
  'happy', 'grumpy', 'tiny', 'giant', 'wild', 'swift', 'iron', 'crystal', 'shadow', 'ghost',
];

const WORD_B = [
  'ninja', 'wizard', 'witch', 'hacker', 'monkey', 'panda', 'otter', 'fox', 'wolf', 'hawk',
  'coder', 'dev', 'guru', 'smith', 'maker', 'builder', 'ranger', 'pilot', 'nomad', 'goblin',
  'dragon', 'phoenix', 'raven', 'tiger', 'koala', 'badger', 'penguin', 'llama', 'gopher', 'crab',
  'labs', 'works', 'forge', 'craft', 'lab', 'hub', 'box', 'ops', 'sh', 'io',
];

const AFFIX_PRE = ['the', 'real', 'its', 'im', 'mr', 'dr', 'x', 'i', 'hey', 'not', 'just', 'iam'];
const AFFIX_POST = ['dev', 'codes', 'code', 'io', 'js', 'py', 'rs', 'hq', 'xyz', 'official', 'tech', 'bot', 'x', 'jr'];

const LEET: Record<string, string> = { a: '4', e: '3', i: '1', o: '0', s: '5', t: '7' };
const ALNUM = 'abcdefghijklmnopqrstuvwxyz0123456789';
const CONSONANTS = 'bcdfghjklmnprstvwz';
const VOWELS = 'aeiouy';

function pick<T>(arr: readonly T[], rng: Rng): T {
  return arr[rng(arr.length)];
}

function maybe(p: number, rng: Rng): boolean {
  return rng(1000) < p * 1000;
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function leet(s: string, rng: Rng): string {
  // Replace a random subset of letters, not all, as real handles do.
  return [...s].map((c) => (LEET[c] && maybe(0.6, rng) ? LEET[c] : c)).join('');
}

/** Trailing numbers people add: birth years, short runs, lucky numbers, repeated digits. */
function numberTail(rng: Rng): string {
  switch (rng(6)) {
    case 0: return String(1970 + rng(43)); // birth year
    case 1: return String(rng(100)).padStart(2, '0'); // 00-99
    case 2: return String(1 + rng(9999));
    case 3: return pick(['007', '42', '69', '99', '123', '1337', '2000', '01', '1', '2'], rng);
    case 4: return String(rng(10)).repeat(2 + rng(3)); // 77, 888
    default: return String(rng(100)).padStart(2, '0') + String(rng(100)).padStart(2, '0');
  }
}

/** A pronounceable-looking nonsense name, e.g. "kavoru". */
function syllables(rng: Rng): string {
  const n = 2 + rng(3);
  let out = '';
  for (let i = 0; i < n; i++) {
    out += CONSONANTS[rng(CONSONANTS.length)] + VOWELS[rng(VOWELS.length)];
    if (maybe(0.25, rng)) out += CONSONANTS[rng(CONSONANTS.length)];
  }
  return out;
}

/** Random keyboard-mash handle, e.g. "xk3q9z". */
function mash(rng: Rng): string {
  const len = 4 + rng(7);
  let out = '';
  for (let i = 0; i < len; i++) out += ALNUM[rng(ALNUM.length)];
  return out;
}

type Pattern = (rng: Rng) => string;

// [weight, pattern]. Weights roughly follow how common each style is.
const PATTERNS: [number, Pattern][] = [
  [14, (r) => pick(FIRST, r) + pick(LAST, r)],                           // johnsmith
  [10, (r) => pick(FIRST, r) + '-' + pick(LAST, r)],                     // john-smith
  [9, (r) => pick(FIRST, r)[0] + pick(LAST, r)],                         // jsmith
  [5, (r) => pick(LAST, r) + pick(FIRST, r)],                            // smithjohn
  [5, (r) => pick(LAST, r) + pick(FIRST, r)[0]],                         // smithj
  [6, (r) => pick(FIRST, r)[0] + '-' + pick(LAST, r)],                   // j-smith
  [10, (r) => pick(FIRST, r) + numberTail(r)],                           // john1987
  [8, (r) => pick(FIRST, r) + pick(LAST, r) + numberTail(r)],            // johnsmith92
  [4, (r) => pick(FIRST, r)[0] + pick(LAST, r) + numberTail(r)],         // jsmith2001
  [7, (r) => pick(WORD_A, r) + pick(WORD_B, r)],                         // pixelninja
  [4, (r) => pick(WORD_A, r) + '-' + pick(WORD_B, r)],                   // lazy-panda
  [5, (r) => pick(WORD_A, r) + pick(WORD_B, r) + numberTail(r)],         // codewizard42
  [4, (r) => pick(AFFIX_PRE, r) + pick(FIRST, r)],                       // itsemma
  [3, (r) => pick(AFFIX_PRE, r) + '-' + pick(FIRST, r) + pick(LAST, r)], // the-johnsmith
  [5, (r) => pick(FIRST, r) + pick(AFFIX_POST, r)],                      // sarahdev
  [4, (r) => pick(FIRST, r) + '-' + pick(AFFIX_POST, r)],                // omar-codes
  [3, (r) => pick(FIRST, r) + pick(LAST, r) + '-' + pick(AFFIX_POST, r)],
  [4, (r) => leet(pick(WORD_A, r) + pick(WORD_B, r), r)],                // h4ckerw1z
  [3, (r) => leet(pick(FIRST, r) + pick(LAST, r), r)],                   // j0hnsm1th
  [4, (r) => syllables(r)],                                              // kavoru
  [3, (r) => syllables(r) + numberTail(r)],                              // kavoru88
  [3, (r) => pick(FIRST, r) + pick(FIRST, r)],                           // annaluca
  [3, (r) => { const f = pick(FIRST, r); return f + f[f.length - 1].repeat(1 + r(3)); }], // sammm
  [3, (r) => mash(r)],                                                   // xk3q9z
  [2, (r) => pick(FIRST, r).slice(0, 3) + pick(LAST, r).slice(0, 3) + numberTail(r)], // johsmi21
  [2, (r) => 'dev' + cap(pick(FIRST, r))],                               // devEmma
];

const TOTAL_WEIGHT = PATTERNS.reduce((s, [w]) => s + w, 0);

function pickPattern(rng: Rng): Pattern {
  let n = rng(TOTAL_WEIGHT);
  for (const [w, p] of PATTERNS) {
    if (n < w) return p;
    n -= w;
  }
  return PATTERNS[0][1];
}

/** Applies casing the way people type their handle, then forces it into GitHub's rules. */
function normalize(raw: string, rng: Rng): string {
  let s = raw.replace(/[^A-Za-z0-9-]/g, '').replace(/-{2,}/g, '-').replace(/^-+|-+$/g, '');
  const style = rng(10);
  if (style === 0) s = cap(s); // Johnsmith
  else if (style === 1) s = s.replace(/(^|-)([a-z])/g, (_, a, b) => a + b.toUpperCase()); // John-Smith
  if (s.length > 39) s = s.slice(0, 39).replace(/-+$/, '');
  return s;
}

/** One plausible-looking GitHub login. Does not check whether it exists. */
export function generateName(rng: Rng = defaultRng): string {
  for (let i = 0; i < 10; i++) {
    const name = normalize(pickPattern(rng)(rng), rng);
    if (isValidLogin(name)) return name;
  }
  return mash(rng) + '1';
}

export function pickFromPool(pool: readonly string[], rng: Rng = defaultRng): string {
  return pick(pool, rng);
}
