// GET /api/game/user/:username — one GitRoulette profile by login.
//   200 {valid:true, profile, statsPeriod} | 400 | 404 | 429 | 502 | 504
import type { Context } from '@netlify/functions';
import { playerHash, recordLookup } from '../../lib/game-activity.js';
import { preflight } from '../../lib/cors.js';
import { json, error } from '../../lib/http.js';
import { gameErrorResponse } from '../../lib/game-http.js';
import { getGameProfile } from '../../lib/game.js';
import { isValidLogin } from '../../lib/game-names.js';

export const config = { path: '/api/game/user/:username' };

export default async (req: Request, context: Context): Promise<Response> => {
  const opt = preflight(req);
  if (opt) return opt;
  if (req.method !== 'GET') return error(req, 405, 'Method not allowed.');

  const fromParams = (context.params as Record<string, string> | undefined)?.username;
  const fromUrl = new URL(req.url).pathname.split('/').filter(Boolean).pop();
  let username = fromParams ?? fromUrl ?? '';
  try {
    username = decodeURIComponent(username);
  } catch {
    return error(req, 400, 'Invalid GitHub username.');
  }
  if (!isValidLogin(username)) return error(req, 400, 'Invalid GitHub username.');

  const player = playerHash(req);
  const self = new URL(req.url).searchParams.get('self') === 'true';
  if (!player && (self || req.headers.has('X-Game-Player'))) {
    return error(req, 400, 'X-Game-Player must be a UUID v4.');
  }
  try {
    const result = await getGameProfile(username);
    await recordLookup(player, self ? 'self' : 'search', result);
    return json(req, result, 200, { 'Cache-Control': 'no-store' });
  } catch (e) {
    return gameErrorResponse(req, e);
  }
};
