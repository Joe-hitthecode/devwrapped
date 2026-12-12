// Postgres access through @netlify/neon. `neon()` reads NETLIFY_DATABASE_URL.
// The client is created lazily so importing this module never throws when
// the env var is missing (local typechecks, smoke tests).
import { neon } from '@netlify/neon';

type Sql = ReturnType<typeof neon>;

let client: Sql | null = null;

export type { Sql };

export function getSql(): Sql {
  if (!client) client = neon();
  return client;
}

/**
 * Creates every table idempotently. This is the runtime fallback for
 * local dev (`netlify dev` does not run the deploy-time migrations).
 *
 * The primary path is the Netlify Database migration system:
 * netlify/database/migrations/0001_create_wraps_globe.sql and
 * 0002_create_podcast_tables.sql hold the same statements, and Netlify
 * applies them automatically just before a production deploy is
 * published, and on every deploy preview against its own database
 * branch. Keep the two in sync: new schema goes in a new migration
 * file first, then mirrored here.
 *
 * wraps / globe_entries: the wrap + globe backend.
 * podcast_messages / rate_limits: SCHEMA ONLY for the podcast feature.
 * No podcast endpoint or logic exists yet; these tables are ready so the
 * guest/host exchanges and the per-IP-plus-handle rate limit have
 * somewhere to live when that logic lands.
 */
export async function ensureSchema(): Promise<void> {
  const sql = getSql();
  await sql`
    CREATE TABLE IF NOT EXISTS wraps (
      handle text primary key,
      year int,
      profile jsonb,
      narration jsonb,
      commits int,
      repos int,
      published bool default false,
      owner_hash text,
      created_at timestamptz default now(),
      updated_at timestamptz default now()
    )`;
  await sql`
    CREATE TABLE IF NOT EXISTS globe_entries (
      handle text primary key references wraps(handle) on delete cascade,
      country char(2) not null,
      owner_hash text not null,
      updated_at timestamptz default now()
    )`;
  await sql`
    CREATE TABLE IF NOT EXISTS podcast_messages (
      id uuid primary key default gen_random_uuid(),
      handle text not null,
      topic_index int not null check (topic_index between 0 and 4),
      host text not null check (host in ('byte','nova','pip')),
      role text not null check (role in ('guest','host')),
      text text not null,
      created_at timestamptz default now()
    )`;
  await sql`
    CREATE TABLE IF NOT EXISTS rate_limits (
      key text primary key,
      window_start timestamptz not null,
      count int not null default 1
    )`;
  await sql`
    CREATE INDEX IF NOT EXISTS wraps_published_idx
      ON wraps (published, updated_at DESC)`;
  await sql`
    CREATE INDEX IF NOT EXISTS podcast_messages_handle_idx
      ON podcast_messages (handle, created_at)`;
}
