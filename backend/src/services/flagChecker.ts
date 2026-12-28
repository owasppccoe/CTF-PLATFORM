import { sha256, normalizeFlag, timingSafeEqual } from '../lib/crypto';
import { supabase } from '../lib/supabase';

interface FlagCheckResult {
  correct: boolean;
  alreadySolved: boolean;
  attemptsExhausted: boolean;
}

/**
 * Check a submitted flag value against the stored hash for a challenge.
 *
 * Security properties:
 * - Normalizes input (trim only — case-sensitive per spec)
 * - SHA-256 hashed before comparison
 * - Constant-time comparison using timingSafeEqual to prevent timing attacks
 * - challenge_flags table is NEVER exposed to the client; this runs server-side only
 */
export async function checkFlag(
  challengeId: string,
  playerId: string,
  submittedValue: string,
  challengeContext?: {
    flagHash?: string;
    maxAttempts?: number | null;
  }
): Promise<FlagCheckResult> {
  // Query prior submissions by this player for this challenge in ONE query (solves + attempt count)
  const { data: playerSubs } = await supabase
    .from('submissions')
    .select('id, is_correct')
    .eq('challenge_id', challengeId)
    .eq('player_id', playerId);

  const subs = playerSubs || [];

  // Check if already solved
  if (subs.some(s => s.is_correct)) {
    return { correct: false, alreadySolved: true, attemptsExhausted: false };
  }

  let flagHash = challengeContext?.flagHash;
  let maxAttempts = challengeContext?.maxAttempts;

  // Fallback: If context wasn't passed, fetch from DB
  if (!flagHash) {
    const { data: challengeData } = await supabase
      .from('challenges')
      .select('max_attempts, challenge_flags(flag_hash)')
      .eq('id', challengeId)
      .single();

    if (!challengeData) {
      return { correct: false, alreadySolved: false, attemptsExhausted: false };
    }

    const flagData = (challengeData as any).challenge_flags;
    if (!flagData) {
      return { correct: false, alreadySolved: false, attemptsExhausted: false };
    }
    flagHash = flagData.flag_hash;
    maxAttempts = challengeData.max_attempts;
  }

  // Check attempt count if max_attempts is configured
  if (maxAttempts !== null && maxAttempts !== undefined) {
    if (subs.length >= maxAttempts) {
      return { correct: false, alreadySolved: false, attemptsExhausted: true };
    }
  }

  // Normalize and hash the submitted value
  const normalized = normalizeFlag(submittedValue);
  const submittedHash = sha256(normalized);

  if (!flagHash) {
    return { correct: false, alreadySolved: false, attemptsExhausted: false };
  }

  // Constant-time comparison
  const correct = timingSafeEqual(submittedHash, flagHash);

  return { correct, alreadySolved: false, attemptsExhausted: false };
}
