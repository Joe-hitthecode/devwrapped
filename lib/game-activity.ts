import { createHash } from 'node:crypto';
import { getSql } from './db.js';
import type { DrawResult } from './game.js';

export const uuidV4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function playerHash(req: Request): string | null {
  const id = req.headers.get('X-Game-Player');
  if (!id || !uuidV4.test(id)) return null;
  return createHash('sha256').update('game:' + id.toLowerCase()).digest('hex');
}

// Keep a database outage from breaking GitHub lookups. Record cache hits too.
export async function recordLookup(player: string | null, source: 'search' | 'self' | 'random',
  result: DrawResult): Promise<void> {
  const username = result.valid ? result.profile.username.toLowerCase() : null;
  try {
    const sql = getSql();
    await sql`
      WITH visitor AS (
        INSERT INTO game_players (player_hash, self_username)
        SELECT ${player}::text, ${source === 'self' ? username : null}::text
        WHERE ${player}::text IS NOT NULL
        ON CONFLICT (player_hash) DO UPDATE SET
          last_seen_at = now(),
          self_username = coalesce(EXCLUDED.self_username, game_players.self_username)
        RETURNING player_hash
      )
      INSERT INTO game_lookups (player_hash, username_lower, source, found)
      VALUES ((SELECT player_hash FROM visitor), ${username}, ${source}, ${result.valid})`;
  } catch {
    console.warn('Game lookup could not be recorded.');
  }
}
