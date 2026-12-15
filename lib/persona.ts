import { generateNarration, type AiNarration } from './ai.js';
import type { Sql } from './db.js';
import type { DevProfile } from './types.js';

// Only validated AI results become assignments. A failed attempt can be retried.
export async function resolvePersona(sql: Sql, profile: DevProfile, year: number,
  generate = generateNarration): Promise<AiNarration | null> {
  const { developerId, topRepoId } = profile;
  if (!developerId || topRepoId === undefined) return null;
  const saved = await sql`
    SELECT narration FROM repo_personas
    WHERE developer_id = ${developerId} AND repo_id = ${topRepoId} AND year = ${year}
  ` as { narration: AiNarration }[];
  if (saved.length) return saved[0].narration;

  const result = await generate(profile, year);
  if (!result) return null;
  // Concurrent first requests must both return the first committed assignment.
  const rows = await sql`
    INSERT INTO repo_personas (developer_id, repo_id, year, narration)
    VALUES (${developerId}, ${topRepoId}, ${year}, ${JSON.stringify(result)}::jsonb)
    ON CONFLICT (developer_id, repo_id, year) DO UPDATE
      SET narration = repo_personas.narration
    RETURNING narration
  ` as { narration: AiNarration }[];
  return rows[0].narration;
}
