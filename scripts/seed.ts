// One-off seed script. Seeds the ~220 generated sample developers into
// `wraps` and `globe_entries` so the globe and feed have content before
// any real user publishes.
//
// Run with the database URL set (locally after `netlify link`, or with
// the URL from the Netlify dashboard):
//   NETLIFY_DATABASE_URL=postgres://... npm run seed
// or, with env loaded from a local .env file:
//   npx netlify dev -- npm run seed   (netlify link first)
//
// Safe to re-run: deterministic data, upserts only.
import { getSql, ensureSchema } from '../lib/db.js';
import { buildSeedDevs } from '../lib/seed-data.js';
import { staticNarration } from '../lib/ai.js';
import type { DevProfile } from '../lib/types.js';

const YEAR = Number(process.env.YEAR ?? 2026);

function seedProfile(dev: ReturnType<typeof buildSeedDevs>[number]): DevProfile {
  const base = {
    key: dev.handle,
    name: dev.name,
    handle: dev.handle,
    initials: dev.initials,
    color: dev.color,
    avatarUrl: '',
    bio: '',
    followers: 0,
    following: 0,
    publicRepos: dev.repos,
    commits: dev.commits,
    repos: dev.repos,
    prs: Math.round(dev.commits / 8),
    totalContrib: dev.commits + Math.round(dev.commits / 8),
    topRepo: dev.topRepo,
    topRepoCommits: Math.round(dev.commits * 0.6),
    starredRepo: dev.topRepo,
    stars: Math.round(dev.commits / 3),
    busyMonth: 'October',
    busyMonthN: Math.round(dev.commits / 6),
    issuesClosed: Math.round(dev.commits / 20),
    linesAdded: 0,
    linesRemoved: 0,
    followersGained: 0,
    persona: dev.persona,
    busy: { date: 'Oct 22', n: Math.max(5, Math.round(dev.commits / 40)), repo: dev.topRepo },
    streak: 10 + (dev.commits % 25),
    drought: 5 + (dev.commits % 10),
    topLang: dev.topLang,
    ghostLang: 'Assembly',
    topRepos: [[dev.topRepo, Math.round(dev.commits * 0.6)]] as [string, number][],
    topLangs: [[dev.topLang, 80]] as [string, number][],
    topContrib: [[dev.topRepo, Math.round(dev.commits * 0.6)]] as [string, number][],
    topForks: [[dev.topRepo, 12]] as [string, number][],
  };
  const narration = staticNarration(base);
  return { ...base, personaLine: narration.personaLine, roasts: narration.roasts, quest: narration.quest };
}

async function main(): Promise<void> {
  if (!process.env.NETLIFY_DATABASE_URL) {
    console.error('NETLIFY_DATABASE_URL is not set. See README.md for how to run the seed.');
    process.exit(1);
  }
  await ensureSchema();
  const sql = getSql();
  const devs = buildSeedDevs();
  for (const dev of devs) {
    const profile = seedProfile(dev);
    await sql`
      INSERT INTO wraps (handle, year, profile, commits, repos, published, updated_at)
      VALUES (${dev.handle}, ${YEAR}, ${JSON.stringify(profile)}::jsonb, ${dev.commits}, ${dev.repos}, true, now())
      ON CONFLICT (handle) DO UPDATE SET
        profile = EXCLUDED.profile,
        commits = EXCLUDED.commits,
        repos = EXCLUDED.repos,
        published = true,
        updated_at = now()`;
    await sql`
      INSERT INTO globe_entries (handle, country, owner_hash, updated_at)
      VALUES (${dev.handle}, ${dev.country}, 'seed', now())
      ON CONFLICT (handle) DO UPDATE SET country = EXCLUDED.country, updated_at = now()`;
  }
  console.log(`Seeded ${devs.length} sample developers into wraps + globe_entries.`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
