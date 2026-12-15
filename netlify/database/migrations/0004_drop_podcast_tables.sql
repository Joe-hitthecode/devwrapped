-- Netlify Database migration 0004: the AI podcast feature is cancelled.
-- Migration 0002 created these tables as schema only; no endpoint or code
-- ever read or wrote them. rate_limits existed only for the podcast
-- endpoint's per-IP limit. 0002 stays as-is so migration history is intact.
DROP INDEX IF EXISTS podcast_messages_handle_idx;
DROP TABLE IF EXISTS podcast_messages;
DROP TABLE IF EXISTS rate_limits;
