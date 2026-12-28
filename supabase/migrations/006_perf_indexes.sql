-- ============================================================
-- Migration 006: Performance indexes
-- ============================================================
-- PERF: Composite indexes for anti-cheat, frozen scoreboard,
--       challenge file FK, and session expiry queries.
-- ============================================================

-- 1. Anti-cheat: shared flag detection query
--    suspiciousActivity.ts: filter by challenge_id, is_correct, submitted_at, include submitted_value + player_id
CREATE INDEX IF NOT EXISTS idx_submissions_cheat_shared
  ON submissions (challenge_id, is_correct, submitted_at DESC)
  INCLUDE (submitted_value, player_id);

-- 2. Anti-cheat: rapid incorrect attempt detection query
--    suspiciousActivity.ts: filter by challenge_id, player_id, is_correct, submitted_at
CREATE INDEX IF NOT EXISTS idx_submissions_cheat_rapid
  ON submissions (challenge_id, player_id, is_correct, submitted_at DESC);

-- 3. Frozen scoreboard query
--    player.ts scoreboard: filter by event_id + lte(updated_at, frozen_at), order total_points DESC, last_correct_at ASC
CREATE INDEX IF NOT EXISTS idx_scoreboard_frozen_rank
  ON scoreboard_cache (event_id, updated_at, total_points DESC, last_correct_at ASC);

-- 4. Challenge files FK lookup (no index on foreign key currently)
--    player.ts file download: filter by challenge_id + id
CREATE INDEX IF NOT EXISTS idx_challenge_files_challenge_id
  ON challenge_files (challenge_id);

-- 5. Login attempts lookup by event + email for audit/analysis
CREATE INDEX IF NOT EXISTS idx_login_attempts_event_email
  ON login_attempts (event_id, email, created_at DESC);
