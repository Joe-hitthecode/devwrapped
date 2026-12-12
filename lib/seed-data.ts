// Seed data: a deterministic generator for ~220 sample developers across
// countries, plus the country list used to validate globe entries.
// Deterministic on purpose: the same seed always produces the same set,
// so re-running the seed script is safe (upserts, no duplicates).

export interface SeedDev {
  handle: string;
  name: string;
  initials: string;
  color: string;
  country: string;
  commits: number;
  repos: number;
  topRepo: string;
  topLang: string;
  persona: string;
}

export const COUNTRIES: { code: string; name: string }[] = [
  { code: 'US', name: 'United States' },
  { code: 'CA', name: 'Canada' },
  { code: 'GB', name: 'United Kingdom' },
  { code: 'DE', name: 'Germany' },
  { code: 'FR', name: 'France' },
  { code: 'NL', name: 'Netherlands' },
  { code: 'SE', name: 'Sweden' },
  { code: 'NO', name: 'Norway' },
  { code: 'DK', name: 'Denmark' },
  { code: 'FI', name: 'Finland' },
  { code: 'PL', name: 'Poland' },
  { code: 'UA', name: 'Ukraine' },
  { code: 'IN', name: 'India' },
  { code: 'PK', name: 'Pakistan' },
  { code: 'BD', name: 'Bangladesh' },
  { code: 'JP', name: 'Japan' },
  { code: 'KR', name: 'South Korea' },
  { code: 'CN', name: 'China' },
  { code: 'TW', name: 'Taiwan' },
  { code: 'SG', name: 'Singapore' },
  { code: 'ID', name: 'Indonesia' },
  { code: 'VN', name: 'Vietnam' },
  { code: 'TH', name: 'Thailand' },
  { code: 'MY', name: 'Malaysia' },
  { code: 'PH', name: 'Philippines' },
  { code: 'AU', name: 'Australia' },
  { code: 'NZ', name: 'New Zealand' },
  { code: 'BR', name: 'Brazil' },
  { code: 'MX', name: 'Mexico' },
  { code: 'AR', name: 'Argentina' },
  { code: 'CL', name: 'Chile' },
  { code: 'CO', name: 'Colombia' },
  { code: 'PE', name: 'Peru' },
  { code: 'NG', name: 'Nigeria' },
  { code: 'KE', name: 'Kenya' },
  { code: 'GH', name: 'Ghana' },
  { code: 'ZA', name: 'South Africa' },
  { code: 'EG', name: 'Egypt' },
  { code: 'LR', name: 'Liberia' },
  { code: 'MA', name: 'Morocco' },
  { code: 'IL', name: 'Israel' },
  { code: 'AE', name: 'United Arab Emirates' },
  { code: 'TR', name: 'Turkey' },
  { code: 'RU', name: 'Russia' },
  { code: 'IE', name: 'Ireland' },
  { code: 'PT', name: 'Portugal' },
  { code: 'ES', name: 'Spain' },
  { code: 'IT', name: 'Italy' },
  { code: 'CH', name: 'Switzerland' },
  { code: 'AT', name: 'Austria' },
  { code: 'BE', name: 'Belgium' },
  { code: 'CZ', name: 'Czechia' },
  { code: 'RO', name: 'Romania' },
  { code: 'GR', name: 'Greece' },
  { code: 'HU', name: 'Hungary' },
  { code: 'IS', name: 'Iceland' },
  { code: 'EE', name: 'Estonia' },
  { code: 'LV', name: 'Latvia' },
  { code: 'LT', name: 'Lithuania' },
];

const COUNTRY_CODES = new Set(COUNTRIES.map((c) => c.code));

export function isValidCountry(code: string): boolean {
  return COUNTRY_CODES.has(code.toUpperCase());
}

const PALETTE = ['#F6339A', '#3DDC97', '#FF9F43', '#7AB8FF', '#D9FF4A', '#FF6EB1'];

const FIRST = [
  'Maya', 'Kofi', 'Zara', 'Leo', 'Nia', 'Amara', 'Diego', 'Sofia', 'Yuki', 'Arjun',
  'Lena', 'Omar', 'Ingrid', 'Mateo', 'Aisha', 'Tomas', 'Priya', 'Noah', 'Elena', 'Felix',
  'Chloe', 'Ravi', 'Hana', 'Lucas', 'Fatima', 'Jonas', 'Anya', 'Carlos', 'Mei', 'Dante',
  'Sara', 'Kenji', 'Lila', 'Anders', 'Tariq', 'Nora', 'Pablo', 'Ivy', 'Sam', 'Rosa',
];

const LAST = [
  'Chen', 'Mensah', 'Ahmed', 'Park', 'Johnson', 'Okafor', 'Silva', 'Tanaka', 'Sharma', 'Novak',
  'Kim', 'Haddad', 'Larsen', 'Garcia', 'Diallo', 'Kaur', 'Muller', 'Costa', 'Nakamura', 'Ali',
  'Rossi', 'Dubois', 'Khan', 'Petrov', 'Santos', 'Weber', 'Ito', 'Fischer', 'Moreau', 'Singh',
  'Berg', 'Haugen', 'Mensah', 'Osei', 'Vargas', 'Lindqvist', 'Adeyemi', 'Kowalski', 'Reyes', 'Dube',
];

const REPOS = [
  'design-system', 'market-api', 'neural-notes', 'cli-tools', 'data-pipeline',
  'auth-kit', 'realtime-chat', 'geo-maps', 'ml-toolkit', 'dev-dashboard',
  'sync-engine', 'form-builder', 'cache-layer', 'task-runner', 'api-gateway',
];

const LANGS = ['TypeScript', 'JavaScript', 'Python', 'Go', 'Rust', 'Java', 'C', 'Ruby'];

const PERSONAS = ['Night Owl', 'Weekend Warrior', 'Burst Coder', '9-to-5er', 'Steady Machine'];

/** Deterministic PRNG (mulberry32) so the seed set never changes. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildSeedDevs(): SeedDev[] {
  const rand = rng(20260226);
  const devs: SeedDev[] = [];
  const used = new Set<string>();
  let i = 0;
  while (devs.length < 220 && i < 5000) {
    i += 1;
    const first = FIRST[Math.floor(rand() * FIRST.length)];
    const last = LAST[Math.floor(rand() * LAST.length)];
    const handle = `${first.toLowerCase()}-${last.toLowerCase()}`;
    if (used.has(handle)) continue;
    used.add(handle);
    devs.push({
      handle,
      name: `${first} ${last}`,
      initials: (first[0] + last[0]).toUpperCase(),
      color: PALETTE[Math.floor(rand() * PALETTE.length)],
      country: COUNTRIES[Math.floor(rand() * COUNTRIES.length)].code,
      commits: 50 + Math.floor(rand() * 2950),
      repos: 3 + Math.floor(rand() * 77),
      topRepo: REPOS[Math.floor(rand() * REPOS.length)],
      topLang: LANGS[Math.floor(rand() * LANGS.length)],
      persona: PERSONAS[Math.floor(rand() * PERSONAS.length)],
    });
  }
  return devs;
}
