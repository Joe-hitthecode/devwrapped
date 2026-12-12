// POST /api/narrate — body {handle}. Returns
// {personaLine, roasts:{gentle,honest,savage}, quest}.
// The prompt is built from the stored profile numbers only. All three
// intensities are generated in a single AI Gateway call and the result is
// cached in wraps.narration. On AI failure, static text is returned.
import { getSql, ensureSchema } from '../../lib/db.js';
import { generateNarration } from '../../lib/ai.js';
import { validateHandle } from '../../lib/github.js';
import { preflight } from '../../lib/cors.js';
import { json, error, readJsonBody } from '../../lib/http.js';
import type { DevProfile, Narration } from '../../lib/types.js';

export const config = { path: '/api/narrate' };

const YEAR = Number(process.env.YEAR ?? 2026);

export default async (req: Request): Promise<Response> => {
  const opt = preflight(req);
  if (opt) return opt;
  if (req.method !== 'POST') return error(req, 405, 'Use POST.');

  const body = await readJsonBody(req);
  const handle = typeof body?.handle === 'string' ? body.handle.toLowerCase() : '';
  if (!validateHandle(handle)) {
    return error(req, 400, 'Invalid GitHub handle.');
  }

  try {
    await ensureSchema();
    const sql = getSql();
    const rows = (await sql`
      SELECT profile, narration FROM wraps
      WHERE handle = ${handle} AND year = ${YEAR}
    `) as { profile: DevProfile | null; narration: Narration | null }[];
    const row = rows[0];
    if (!row?.profile) {
      return error(req, 404, `No wrap for "${handle}" yet. Call GET /api/profile/${handle} first.`);
    }
    if (row.narration) return json(req, row.narration);

    const narration = await generateNarration(row.profile);
    await sql`
      UPDATE wraps SET narration = ${JSON.stringify(narration)}::jsonb, updated_at = now()
      WHERE handle = ${handle}`;
    return json(req, narration);
  } catch {
    return error(req, 500, 'Something went wrong writing this narration.');
  }
};
