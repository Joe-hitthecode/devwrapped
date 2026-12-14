// GET /api/top-language?limit=5 — the most common top language across
// published wraps, with a ranked breakdown. Reads wraps.profile->>'topLang'.
import { getSql } from '../../lib/db.js';
import { preflight } from '../../lib/cors.js';
import { json, error } from '../../lib/http.js';

export const config = { path: '/api/top-language' };

interface Row {
  language: string;
  devs: number;
}

export default async (req: Request): Promise<Response> => {
  const opt = preflight(req);
  if (opt) return opt;
  if (req.method !== 'GET') return error(req, 405, 'Method not allowed.');

  const raw = new URL(req.url).searchParams.get('limit');
  let limit = 5;
  if (raw !== null) {
    const parsed = Number.parseInt(raw, 10);
    if (Number.isNaN(parsed)) return error(req, 400, 'limit must be a number.');
    limit = Math.min(25, Math.max(1, parsed));
  }

  try {
    const sql = getSql();
    const rows = (await sql`
      SELECT profile->>'topLang' AS language, COUNT(*)::int AS devs
      FROM wraps
      WHERE published = true AND coalesce(profile->>'topLang', '') <> ''
      GROUP BY 1
      ORDER BY devs DESC, language ASC
      LIMIT ${limit}
    `) as Row[];
    const total = rows.reduce((s, r) => s + r.devs, 0);
    return json(
      req,
      {
        topLanguage: rows[0]?.language ?? null,
        languages: rows.map((r) => ({ language: r.language, devs: r.devs })),
        totalDevs: total,
      },
      200,
      { 'Cache-Control': 'public, max-age=30, stale-while-revalidate=120' },
    );
  } catch {
    return error(req, 500, 'Something went wrong loading top languages.');
  }
};
