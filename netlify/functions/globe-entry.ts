// PUT /api/globe/entry — body {handle, country}, header X-Owner-Token.
// Upserts the user's globe pin. Commits and repos come from the stored
// wrap, NEVER from the client. Returns {handle, country, rank}.
//
// DELETE /api/globe/entry — same token check, removes the pin.
// Body {handle}, or ?handle= as a fallback. Returns {removed: true}.
import { getSql, ensureSchema } from '../../lib/db.js';
import type { Sql } from '../../lib/db.js';
import { verifyOwnerToken } from '../../lib/auth.js';
import { validateHandle } from '../../lib/github.js';
import { isValidCountry } from '../../lib/seed-data.js';
import { preflight } from '../../lib/cors.js';
import { json, error, readJsonBody } from '../../lib/http.js';

export const config = { path: '/api/globe/entry' };

const YEAR = Number(process.env.YEAR ?? 2026);

async function loadOwnedWrap(
  sql: Sql,
  handle: string,
  token: string | null,
): Promise<{ ok: true; commits: number } | { ok: false; status: number; message: string }> {
  if (!token) {
    return { ok: false, status: 401, message: 'Missing X-Owner-Token header.' };
  }
  const rows = (await sql`
    SELECT owner_hash, commits FROM wraps WHERE handle = ${handle} AND year = ${YEAR}
  `) as { owner_hash: string | null; commits: number }[];
  const row = rows[0];
  if (!row) {
    return { ok: false, status: 404, message: `No wrap for "${handle}" yet.` };
  }
  if (!row.owner_hash || !verifyOwnerToken(token, row.owner_hash)) {
    return {
      ok: false,
      status: 403,
      message: 'That owner token does not match this wrap. Publish it first, then use the token from publish time.',
    };
  }
  return { ok: true, commits: row.commits };
}

export default async (req: Request): Promise<Response> => {
  const opt = preflight(req);
  if (opt) return opt;

  const token = req.headers.get('x-owner-token');
  const body = await readJsonBody(req);
  const queryHandle = new URL(req.url).searchParams.get('handle');
  const rawHandle =
    typeof body?.handle === 'string' ? body.handle : (queryHandle ?? '');
  const handle = rawHandle.toLowerCase();
  if (!validateHandle(handle)) {
    return error(req, 400, 'Invalid GitHub handle.');
  }

  try {
    await ensureSchema();
    const sql = getSql();

    if (req.method === 'PUT') {
      const country =
        typeof body?.country === 'string' ? body.country.toUpperCase() : '';
      if (!isValidCountry(country)) {
        return error(req, 400, 'Unknown country code.');
      }
      const owned = await loadOwnedWrap(sql, handle, token);
      if (!owned.ok) return error(req, owned.status, owned.message);
      const hashRows = (await sql`
        SELECT owner_hash FROM wraps WHERE handle = ${handle}
      `) as { owner_hash: string }[];
      const ownerHash = hashRows[0]?.owner_hash;
      if (!ownerHash) return error(req, 403, 'This wrap has no owner yet.');
      await sql`
        INSERT INTO globe_entries (handle, country, owner_hash, updated_at)
        VALUES (${handle}, ${country}, ${ownerHash}, now())
        ON CONFLICT (handle) DO UPDATE SET country = EXCLUDED.country, updated_at = now()`;
      const rankRows = (await sql`
        SELECT COUNT(*)::int AS better
        FROM globe_entries g
        JOIN wraps w ON w.handle = g.handle
        WHERE w.commits > ${owned.commits}
      `) as { better: number }[];
      const rank = (rankRows[0]?.better ?? 0) + 1;
      return json(req, { handle, country, rank });
    }

    if (req.method === 'DELETE') {
      const owned = await loadOwnedWrap(sql, handle, token);
      if (!owned.ok) return error(req, owned.status, owned.message);
      await sql`DELETE FROM globe_entries WHERE handle = ${handle}`;
      return json(req, { removed: true });
    }

    return error(req, 405, 'Use PUT to place a pin or DELETE to remove it.');
  } catch {
    return error(req, 500, 'Something went wrong with the globe entry.');
  }
};
