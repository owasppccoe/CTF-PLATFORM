import 'dotenv/config';
import { supabase } from '../src/lib/supabase';

export async function resetPlayerProgress(emailToReset?: string) {
  const email = (emailToReset || process.argv[2] || process.env.PLAYER_EMAIL || '').trim().toLowerCase();

  if (!email) {
    console.error('Usage: npm run reset:progress -- <player-email>');
    console.error('   or: PLAYER_EMAIL=<player-email> npm run reset:progress');
    process.exit(1);
  }

  console.log(`\n========================================`);
  console.log(`Resetting player progress for: ${email}`);
  console.log(`========================================\n`);

  // 1. Fetch player
  const { data: player, error: playerError } = await supabase
    .from('players')
    .select('id, email, name')
    .eq('email', email)
    .maybeSingle();

  if (playerError) {
    console.error('Error fetching player:', playerError);
    process.exit(1);
  }

  if (!player) {
    console.error(`Player with email "${email}" not found.`);
    process.exit(1);
  }

  console.log(`Found player: ${player.name} (${player.email}) [ID: ${player.id}]`);

  // 2. Count existing submissions
  const { data: existingSubs } = await supabase
    .from('submissions')
    .select('id, is_correct, points_awarded, challenge_id')
    .eq('player_id', player.id);

  console.log(`Total submissions to remove: ${existingSubs?.length ?? 0}`);

  // 3. Delete submissions
  const { error: deleteSubsError } = await supabase
    .from('submissions')
    .delete()
    .eq('player_id', player.id);

  if (deleteSubsError) {
    console.error('Failed to delete submissions:', deleteSubsError);
    process.exit(1);
  }
  console.log(`✓ Deleted ${existingSubs?.length ?? 0} submissions`);

  // 4. Reset / Delete scoreboard cache
  const { error: deleteScoreError } = await supabase
    .from('scoreboard_cache')
    .delete()
    .eq('player_id', player.id);

  if (deleteScoreError) {
    console.error('Failed to delete scoreboard cache:', deleteScoreError);
  } else {
    console.log(`✓ Removed scoreboard cache entry`);
  }

  // 5. Delete reactions
  const { error: deleteReactionsError } = await supabase
    .from('challenge_reactions')
    .delete()
    .eq('player_id', player.id);

  if (deleteReactionsError) {
    console.error('Failed to delete challenge reactions:', deleteReactionsError);
  } else {
    console.log(`✓ Cleared challenge reactions`);
  }

  // 6. Clean up suspicious flags for this player
  const { data: flags } = await supabase
    .from('suspicious_flags')
    .select('id, related_player_ids')
    .contains('related_player_ids', [player.id]);

  if (flags && flags.length > 0) {
    for (const flag of flags) {
      const remainingPlayers = (flag.related_player_ids || []).filter((id: string) => id !== player.id);
      if (remainingPlayers.length === 0) {
        await supabase.from('suspicious_flags').delete().eq('id', flag.id);
      } else {
        await supabase.from('suspicious_flags').update({ related_player_ids: remainingPlayers }).eq('id', flag.id);
      }
    }
    console.log(`✓ Cleaned up ${flags.length} suspicious flag entries`);
  }

  console.log(`\n========================================`);
  console.log(`Player progress successfully reset!`);
  console.log(`- Solves & Attempts: 0`);
  console.log(`- Score: 0 points`);
  console.log(`- Account & credentials remain active.`);
  console.log(`========================================\n`);
}

if (require.main === module || process.argv[1]?.includes('reset_player_progress')) {
  resetPlayerProgress();
}
