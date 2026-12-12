// GET /api/feed?limit=12 — latest published wraps as FeedPerson[].
// Default limit 12, max 50.
import { getSql, ensureSchema } from '../../lib/db.js';
import { preflight } from '../../lib/cors.js';
import { json, error } from '../../lib/http.js';
import type { FeedPerson } from '../../lib/types.js';

export const config = { path: '/api/feed' };

export default async (req: Request): Promise<Response> => {
  const opt = preflight(req);
  if (opt) return opt;

  const raw = new URL(req.url).searchParams.get('limit');
  let limit = 12;
  if (raw !== null) {
    const parsed = Number.parseInt(raw, 10);
    if (Number.isNaN(parsed)) return error(req, 400, 'limit must be a number.');
    limit = Math.min(50, Math.max(1, parsed));
  }

  try {
    await ensureSchema();
    const sql = getSql();
    const rows = (await sql`
      SELECT
        profile->>'name' AS name,
        profile->>'initials' AS initials,
        profile->>'color' AS color,
        commits,
        profile->>'persona' AS persona,
        profile->>'topRepo' AS "topRepo",
        profile->>'topLang' AS "topLang",
        profile->>'personaLine' AS line
      FROM wraps
      WHERE published = true
      ORDER BY updated_at DESC
      LIMIT ${limit}
    `) as FeedPerson[];
    return json(req, rows);
  } catch {
    return error(req, 500, 'Something went wrong loading the feed.');
  }
};
