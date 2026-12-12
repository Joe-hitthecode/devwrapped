// GET /api/globe — globe stats, top countries, all pinned devs, and the
// top-50 leaderboard, all computed with SQL aggregates. Lat/lng stay
// client-side (scatter() from the country code).
import { getSql, ensureSchema } from '../../lib/db.js';
import { preflight } from '../../lib/cors.js';
import { json, error } from '../../lib/http.js';
import type { GlobeDev, GlobeResponse } from '../../lib/types.js';

export const config = { path: '/api/globe' };

export default async (req: Request): Promise<Response> => {
  const opt = preflight(req);
  if (opt) return opt;

  const cacheHeaders = {
    'Cache-Control': 'public, max-age=30, stale-while-revalidate=120',
  };
  try {
    await ensureSchema();
    const sql = getSql();

    const statsRows = (await sql`
      SELECT
        COUNT(*)::int AS developers,
        COALESCE(SUM(w.commits), 0)::int AS commits,
        COALESCE(SUM(w.repos), 0)::int AS projects
      FROM globe_entries g
      JOIN wraps w ON w.handle = g.handle
    `) as { developers: number; commits: number; projects: number }[];
    const stats = statsRows[0] ?? { developers: 0, commits: 0, projects: 0 };

    const topCountryRows = (await sql`
      SELECT g.country AS country, SUM(w.commits)::int AS commits
      FROM globe_entries g
      JOIN wraps w ON w.handle = g.handle
      GROUP BY g.country
      ORDER BY commits DESC
      LIMIT 1
    `) as { country: string; commits: number }[];

    const countries = (await sql`
      SELECT
        g.country AS country,
        SUM(w.commits)::int AS commits,
        COUNT(*)::int AS developers
      FROM globe_entries g
      JOIN wraps w ON w.handle = g.handle
      GROUP BY g.country
      ORDER BY commits DESC
      LIMIT 20
    `) as { country: string; commits: number; developers: number }[];

    const devs = (await sql`
      SELECT
        g.handle AS handle,
        w.profile->>'name' AS name,
        w.profile->>'initials' AS initials,
        w.profile->>'color' AS color,
        g.country AS country,
        w.commits AS commits,
        w.repos AS repos
      FROM globe_entries g
      JOIN wraps w ON w.handle = g.handle
      ORDER BY w.commits DESC
    `) as GlobeDev[];

    const leaderboard = (await sql`
      SELECT
        ROW_NUMBER() OVER (ORDER BY w.commits DESC)::int AS rank,
        g.handle AS handle,
        w.profile->>'name' AS name,
        g.country AS country,
        w.commits AS commits
      FROM globe_entries g
      JOIN wraps w ON w.handle = g.handle
      ORDER BY w.commits DESC
      LIMIT 50
    `) as { rank: number; handle: string; name: string; country: string; commits: number }[];

    const body: GlobeResponse = {
      stats: {
        developers: stats.developers,
        commits: stats.commits,
        projects: stats.projects,
        topCountry: topCountryRows[0]?.country ?? null,
      },
      countries,
      devs,
      leaderboard,
    };
    return json(req, body, 200, cacheHeaders);
  } catch {
    return error(req, 500, 'Something went wrong loading the globe.');
  }
};
