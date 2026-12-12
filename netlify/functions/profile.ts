// GET /api/profile/:handle — returns a DevProfile built from real GitHub
// data. Caches in `wraps` for 6 hours.
//
// Optional X-GitHub-Token header: when present it is used for this one
// GraphQL call only, so the user's private contributions count. It is
// never stored and never logged. The frontend does not send it yet.
import type { Context } from '@netlify/functions';
import { getSql, ensureSchema } from '../../lib/db.js';
import {
  fetchGitHubProfile,
  validateHandle,
  GitHubNotFoundError,
  GitHubRateLimitError,
  GitHubUpstreamError,
} from '../../lib/github.js';
import { preflight } from '../../lib/cors.js';
import { json, error } from '../../lib/http.js';
import type { DevProfile } from '../../lib/types.js';

export const config = { path: '/api/profile/:handle' };

const CACHE_MS = 6 * 60 * 60 * 1000;
const YEAR = Number(process.env.YEAR ?? 2026);

export default async (req: Request, context: Context): Promise<Response> => {
  const opt = preflight(req);
  if (opt) return opt;

  const fromParams = (context.params as Record<string, string> | undefined)?.handle;
  const fromUrl = req.url.split('?')[0].split('/').filter(Boolean).pop();
  const handle = (fromParams ?? fromUrl ?? '').toLowerCase();
  if (!validateHandle(handle)) {
    return error(req, 400, 'Invalid GitHub handle.');
  }

  let cached: { profile: DevProfile; updated_at: string } | null = null;
  try {
    await ensureSchema();
    const sql = getSql();
    const rows = (await sql`
      SELECT profile, updated_at FROM wraps
      WHERE handle = ${handle} AND year = ${YEAR}
    `) as { profile: DevProfile; updated_at: string }[];
    cached = rows[0] ?? null;
    if (cached?.profile && Date.now() - new Date(cached.updated_at).getTime() < CACHE_MS) {
      return json(req, cached.profile);
    }

    const userToken = req.headers.get('x-github-token');
    const token = userToken ?? process.env.GITHUB_TOKEN;
    if (!token) {
      return error(
        req,
        500,
        'GitHub is not configured on this backend (GITHUB_TOKEN is missing).',
      );
    }
    const profile = await fetchGitHubProfile(handle, token, YEAR);
    await sql`
      INSERT INTO wraps (handle, year, profile, commits, repos, updated_at)
      VALUES (${handle}, ${YEAR}, ${JSON.stringify(profile)}::jsonb, ${profile.commits}, ${profile.repos}, now())
      ON CONFLICT (handle) DO UPDATE SET
        profile = EXCLUDED.profile,
        commits = EXCLUDED.commits,
        repos = EXCLUDED.repos,
        updated_at = now()`;
    return json(req, profile);
  } catch (e) {
    if (e instanceof GitHubNotFoundError) {
      return error(req, 404, `No GitHub user named "${handle}".`);
    }
    if (e instanceof GitHubRateLimitError) {
      return error(req, 429, 'GitHub rate limit reached. Try again in a few minutes.');
    }
    if (e instanceof GitHubUpstreamError) {
      // Upstream failed but we have a stale copy: serve it and say so.
      if (cached?.profile) {
        return json(req, { ...cached.profile, stale: true });
      }
      return error(req, e.status, e.message);
    }
    return error(req, 500, 'Something went wrong building this wrap.');
  }
};
