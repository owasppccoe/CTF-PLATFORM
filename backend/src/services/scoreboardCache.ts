import { supabase } from '../lib/supabase';

/**
 * Recomputes the scoreboard cache entry for a specific player in an event.
 * Called immediately after a correct submission — no cron needed at this scale.
 */
export async function refreshScoreboardForPlayer(
  eventId: string,
  playerId: string
): Promise<void> {
  try {
    // Aggregate this player's correct submissions for the event
    const { data: submissions, error } = await supabase
      .from('submissions')
      .select('challenge_id, points_awarded, submitted_at')
      .eq('event_id', eventId)
      .eq('player_id', playerId)
      .eq('is_correct', true)
      .order('submitted_at', { ascending: true });

    if (error || !submissions) return;

    // Deduplicate by challenge_id: each challenge can only be scored once (prevents race condition exploitation)
    const uniqueSolves = new Map<string, { points: number; submitted_at: string }>();
    for (const sub of submissions) {
      if (!uniqueSolves.has(sub.challenge_id)) {
        uniqueSolves.set(sub.challenge_id, {
          points: sub.points_awarded ?? 0,
          submitted_at: sub.submitted_at,
        });
      }
    }

    const uniqueValues = Array.from(uniqueSolves.values());
    const totalPoints = uniqueValues.reduce((sum, item) => sum + item.points, 0);
    const challengesSolved = uniqueValues.length;
    const lastCorrectAt = uniqueValues.length > 0
      ? uniqueValues[uniqueValues.length - 1].submitted_at
      : null;

    // Upsert into scoreboard_cache
    await supabase.from('scoreboard_cache').upsert(
      {
        event_id: eventId,
        player_id: playerId,
        total_points: totalPoints,
        challenges_solved: challengesSolved,
        last_correct_at: lastCorrectAt,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'event_id,player_id' }
    );
  } catch (err) {
    console.error('[ScoreboardCache Error]', err);
  }
}
