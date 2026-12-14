// GET /api/game/random-user — one GitRoulette draw. Never cached.
//   200 {valid:true, profile, statsPeriod} | 200 {valid:false, username?}
//   GitHub failures are API errors (429 / 504 / 502), never misses.
import { preflight } from '../../lib/cors.js';
import { json, error } from '../../lib/http.js';
import { gameErrorResponse } from '../../lib/game-http.js';
import { drawRandomUser } from '../../lib/game.js';

export const config = { path: '/api/game/random-user' };

export default async (req: Request): Promise<Response> => {
  const opt = preflight(req);
  if (opt) return opt;
  if (req.method !== 'GET') return error(req, 405, 'Method not allowed.');

  try {
    return json(req, await drawRandomUser(), 200, { 'Cache-Control': 'no-store' });
  } catch (e) {
    return gameErrorResponse(req, e, { 'Cache-Control': 'no-store' });
  }
};
