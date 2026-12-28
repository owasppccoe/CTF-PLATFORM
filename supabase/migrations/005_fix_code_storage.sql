-- ============================================================
-- Migration 005: Fix plaintext code storage + Player session expiry
-- ============================================================
-- SEC-001: Move plaintext access codes from code_hash concatenation
--          into a dedicated access_code_plain column.
-- SEC-004: Add expires_at to sessions table for session TTL enforcement.
-- ============================================================

-- 1. Add access_code_plain column to event_players
ALTER TABLE event_players
  ADD COLUMN IF NOT EXISTS access_code_plain TEXT;

-- 2. Migrate existing concatenated records: split "code:hash" → separate fields
UPDATE event_players
SET
  access_code_plain = split_part(code_hash, ':', 1),
  code_hash         = split_part(code_hash, ':', 2)
WHERE code_hash LIKE '%:%';

-- 3. Add partial index for admin queries on access_code_plain
CREATE INDEX IF NOT EXISTS idx_event_players_code_plain
  ON event_players (event_id, access_code_plain)
  WHERE access_code_plain IS NOT NULL;

-- 4. Add expires_at column to sessions table (SEC-004)
ALTER TABLE sessions
  ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;

-- 5. Set default expiry for existing sessions (7 days from now, since we don't know event end)
UPDATE sessions
SET expires_at = now() + INTERVAL '7 days'
WHERE expires_at IS NULL;

-- 6. Index for efficient expired session cleanup
CREATE INDEX IF NOT EXISTS idx_sessions_expires
  ON sessions (expires_at)
  WHERE revoked = false;
