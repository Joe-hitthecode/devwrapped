// POST /api/narrate returns the same persona as the profile and retries failed AI calls.
import { resolvePersona } from '../../lib/persona.js';
import { getSql } from '../../lib/db.js';
import { generateNarration } from '../../lib/ai.js';
import { validateHandle } from '../../lib/github.js';
import { preflight } from '../../lib/cors.js';
import { json, error, readJsonBody } from '../../lib/http.js';
import type { DevProfile } from '../../lib/types.js';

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
    const sql = getSql();
    const rows = (await sql`
      SELECT profile FROM wraps
      WHERE handle = ${handle} AND year = ${YEAR}
    `) as { profile: DevProfile | null }[];
    const row = rows[0];
    if (!row?.profile) {
      return error(req, 404, `No wrap for "${handle}" yet. Call GET /api/profile/${handle} first.`);
    }
    const { profile } = row;
    if (!profile.developerId || profile.topRepoId === undefined) {
      return error(req, 409, `Refresh GET /api/profile/${handle} to load repository activity.`);
    }
    const { persona, personaLine, roasts, quest, aiGenerated } = profile;
    if (aiGenerated) return json(req, { persona, personaLine, roasts, quest, aiGenerated });

    const narration = await resolvePersona(sql, profile, YEAR);
    if (!narration) return json(req, { persona, personaLine, roasts, quest, aiGenerated: false });
    const result = { ...narration, aiGenerated: true };
    const updated = await sql`
      UPDATE wraps SET narration = ${JSON.stringify(narration)}::jsonb,
        profile = profile || ${JSON.stringify(result)}::jsonb
      WHERE handle = ${handle} AND year = ${YEAR}
        AND profile->>'developerId' = ${profile.developerId}
        AND profile->>'topRepoId' = ${profile.topRepoId}
      RETURNING handle`;
    if (!updated.length) return error(req, 409, 'Profile changed. Reload the wrap.');
    return json(req, result);
  } catch {
    return error(req, 500, 'Something went wrong writing this narration.');
  }
};
