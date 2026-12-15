import { preflight } from '../../lib/cors.js';
import { getSql } from '../../lib/db.js';
import { playerHash, uuidV4 } from '../../lib/game-activity.js';
import { error, json, readJsonBody } from '../../lib/http.js';

export const config = { path: '/api/game/results' };

export default async (req: Request): Promise<Response> => {
  const opt = preflight(req);
  if (opt) return opt;
  if (req.method !== 'POST') return error(req, 405, 'Use POST.');
  const player = playerHash(req);
  if (!player) return error(req, 400, 'X-Game-Player must be a UUID v4.');
  const { gameId, outcome, score } = await readJsonBody(req) ?? {};
  if (typeof gameId !== 'string' || !uuidV4.test(gameId) ||
      (outcome !== 'win' && outcome !== 'loss') ||
      typeof score !== 'number' || !Number.isInteger(score) || score < 0 || score > 2147483647) {
    return error(req, 400, 'Expected a UUID v4 gameId, win or loss outcome and nonnegative integer score.');
  }
  try {
    const sql = getSql();
    const rows = await sql`
      WITH visitor AS (
        INSERT INTO game_players (player_hash) VALUES (${player})
        ON CONFLICT (player_hash) DO UPDATE SET last_seen_at = now()
        RETURNING player_hash
      )
      INSERT INTO game_results (player_hash, game_id, outcome, score)
      SELECT player_hash, ${gameId}::uuid, ${outcome}, ${score}::integer FROM visitor
      ON CONFLICT (player_hash, game_id) DO NOTHING
      RETURNING game_id`;
    return json(req, { recorded: rows.length === 1 }, rows.length ? 201 : 200);
  } catch {
    return error(req, 503, 'Game result could not be saved. Retry with the same gameId.');
  }
};
