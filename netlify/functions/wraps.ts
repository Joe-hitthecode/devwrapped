// POST /api/wraps — body {handle}. Publishes the wrap and returns
// {ownerToken}. The token is generated once, only its SHA-256 is stored
// as owner_hash, and the token itself is returned exactly once. The
// client keeps it in localStorage; there is no login, so the token is
// the only ownership proof. Re-publishing generates a NEW token and
// invalidates the old one.
import { getSql, ensureSchema } from '../../lib/db.js';
import { generateOwnerToken, hashOwnerToken } from '../../lib/auth.js';
import { validateHandle } from '../../lib/github.js';
import { preflight } from '../../lib/cors.js';
import { json, error, readJsonBody } from '../../lib/http.js';

export const config = { path: '/api/wraps' };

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
      SELECT handle FROM wraps WHERE handle = ${handle} AND year = ${YEAR}
    `) as { handle: string }[];
    if (!rows[0]) {
      return error(req, 404, `No wrap for "${handle}" yet. Call GET /api/profile/${handle} first.`);
    }
    const ownerToken = generateOwnerToken();
    const ownerHash = hashOwnerToken(ownerToken);
    await sql`
      UPDATE wraps
      SET published = true, owner_hash = ${ownerHash}, updated_at = now()
      WHERE handle = ${handle}`;
    return json(req, { ownerToken });
  } catch {
    return error(req, 500, 'Something went wrong publishing this wrap.');
  }
};
