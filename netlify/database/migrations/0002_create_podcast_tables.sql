-- Netlify Database migration 0002: podcast tables (schema only).
-- No podcast endpoint or logic uses these yet. They are here so the
-- tables exist when the podcast logic lands, on production and on
-- every deploy preview branch. Kept in sync with the runtime fallback
-- in lib/db.ts (ensureSchema).
CREATE TABLE IF NOT EXISTS podcast_messages (
  id uuid primary key default gen_random_uuid(),
  handle text not null,
  topic_index int not null check (topic_index between 0 and 4),
  host text not null check (host in ('byte','nova','pip')),
  role text not null check (role in ('guest','host')),
  text text not null,
  created_at timestamptz default now()
);
CREATE TABLE IF NOT EXISTS rate_limits (
  key text primary key,
  window_start timestamptz not null,
  count int not null default 1
);
CREATE INDEX IF NOT EXISTS podcast_messages_handle_idx ON podcast_messages (handle, created_at);
