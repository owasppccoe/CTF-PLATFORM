import 'dotenv/config';
import { supabase } from '../src/lib/supabase';
import { sha256 } from '../src/lib/crypto';

// Realistic CTF Player profiles with handles and access codes
const SEED_PLAYERS = [
  { name: '0xGhost', email: 'ghost@ctf.local', code: 'GHOST2025' },
  { name: 'CipherPunk', email: 'cipherpunk@ctf.local', code: 'CIPHER2025' },
  { name: 'BinaryNinja', email: 'ninja@ctf.local', code: 'NINJA2025' },
  { name: 'NeoMatrix', email: 'neo@ctf.local', code: 'NEO2025' },
  { name: 'NullPointer', email: 'nullptr@ctf.local', code: 'NULLPTR2025' },
  { name: 'ByteMaster', email: 'bytemaster@ctf.local', code: 'BYTE2025' },
  { name: 'CryptoKip', email: 'cryptokip@ctf.local', code: 'KIP2025' },
  { name: 'BitFlipper', email: 'bitflipper@ctf.local', code: 'FLIP2025' },
];

async function seed() {
  console.log('--- Starting Player & Scoreboard Seeding ---');

  // 1. Get or create an active event
  let { data: event } = await supabase
    .from('events')
    .select('id, name')
    .eq('status', 'active')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!event) {
    // If no active event, check any event
    const { data: anyEvent } = await supabase.from('events').select('id, name').limit(1).maybeSingle();
    if (anyEvent) {
      event = anyEvent;
      await supabase.from('events').update({ status: 'active' }).eq('id', event.id);
      console.log(`Activated existing event: "${event.name}" (${event.id})`);
    } else {
      // Create one
      const { data: newEvt, error: evtErr } = await supabase
        .from('events')
        .insert({
          name: 'CyberDefend 2025 CTF',
          description: 'Official Championship CTF Event',
          start_time: new Date().toISOString(),
          end_time: new Date(Date.now() + 7 * 86400 * 1000).toISOString(),
          status: 'active',
          scoreboard_visible: true,
        })
        .select('id, name')
        .single();

      if (evtErr || !newEvt) {
        console.error('Failed to create event:', evtErr);
        process.exit(1);
      }
      event = newEvt;
      console.log(`Created new event: "${event.name}" (${event.id})`);
    }
  } else {
    console.log(`Using active event: "${event.name}" (${event.id})`);
  }

  // 2. Ensure some challenges exist for this event so submissions make sense
  let { data: challenges } = await supabase
    .from('challenges')
    .select('id, title, points')
    .eq('event_id', event.id);

  if (!challenges || challenges.length === 0) {
    console.log('No challenges found for event. Creating sample challenges...');
    // Create a default category
    const { data: category } = await supabase
      .from('categories')
      .insert({ event_id: event.id, name: 'Web Exploitation' })
      .select('id')
      .single();

    const sampleChallenges = [
      { event_id: event.id, category_id: category?.id, title: 'Sanity Check', points: 50, difficulty: 'easy', visible: true, description: 'Welcome challenge' },
      { event_id: event.id, category_id: category?.id, title: 'Inspect Element', points: 100, difficulty: 'easy', visible: true, description: 'Find the hidden flag' },
      { event_id: event.id, category_id: category?.id, title: 'SQL Injection 101', points: 150, difficulty: 'medium', visible: true, description: 'Bypass authentication' },
      { event_id: event.id, category_id: category?.id, title: 'Buffer Overflow', points: 300, difficulty: 'hard', visible: true, description: 'Hijack control flow' },
      { event_id: event.id, category_id: category?.id, title: 'Crypto RSA Broken', points: 250, difficulty: 'medium', visible: true, description: 'Factorize weak moduli' },
    ];

    const { data: insertedChallenges } = await supabase
      .from('challenges')
      .insert(sampleChallenges)
      .select('id, title, points');

    challenges = insertedChallenges || [];
  }

  console.log(`Found ${challenges.length} challenge(s) for event.`);

  // 3. Upsert Players and Enroll them in event_players
  const createdPlayers: Array<{ id: string; name: string; email: string; code: string }> = [];

  for (const p of SEED_PLAYERS) {
    const { data: player, error: pErr } = await supabase
      .from('players')
      .upsert({ email: p.email.toLowerCase(), name: p.name }, { onConflict: 'email' })
      .select('id, name, email')
      .single();

    if (pErr || !player) {
      console.error(`Failed to upsert player ${p.name}:`, pErr);
      continue;
    }

    const codeHash = sha256(p.code);
    await supabase.from('event_players').upsert(
      {
        event_id: event.id,
        player_id: player.id,
        code_hash: codeHash,
        access_code_plain: p.code,
        invited_at: new Date().toISOString(),
      },
      { onConflict: 'event_id,player_id' }
    );

    createdPlayers.push({ id: player.id, name: player.name, email: player.email, code: p.code });
  }

  console.log(`Enrolled ${createdPlayers.length} players in event.`);

  // 4. Generate realistic solves and submissions
  console.log('Generating submissions and populating scoreboard...');

  // Assign solving distribution: top players solve more challenges
  // Ghost: 5 solves, CipherPunk: 4, BinaryNinja: 3, Neo: 2, NullPointer: 2, ByteMaster: 1, CryptoKip: 1, BitFlipper: 0
  const solveCounts = [5, 4, 3, 2, 2, 1, 1, 0];

  for (let i = 0; i < createdPlayers.length; i++) {
    const player = createdPlayers[i];
    const solvesWanted = Math.min(solveCounts[i] ?? 1, challenges.length);

    let totalPoints = 0;
    let lastCorrectAt: string | null = null;

    for (let c = 0; c < solvesWanted; c++) {
      const challenge = challenges[c];
      const timeOffsetMinutes = (i * 15) + (c * 20) + 5; // spread out solve times
      const solveTime = new Date(Date.now() - (timeOffsetMinutes * 60 * 1000)).toISOString();

      // Insert submission record
      await supabase.from('submissions').insert({
        event_id: event.id,
        challenge_id: challenge.id,
        player_id: player.id,
        submitted_value: `CTF{flag_solved_by_${player.name}}`,
        is_correct: true,
        points_awarded: challenge.points,
        submitted_at: solveTime,
        ip: `192.168.1.${10 + i}`,
      });

      totalPoints += challenge.points;
      lastCorrectAt = solveTime;
    }

    // Upsert into scoreboard_cache
    await supabase.from('scoreboard_cache').upsert(
      {
        event_id: event.id,
        player_id: player.id,
        total_points: totalPoints,
        challenges_solved: solvesWanted,
        last_correct_at: lastCorrectAt,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'event_id,player_id' }
    );
  }

  console.log('\n======================================================');
  console.log('🎉 Seeding Complete! Scoreboard is now populated!');
  console.log('======================================================');
  console.log('\nPlayer Credentials to test player login (/login):');
  createdPlayers.forEach(p => {
    console.log(`- Handle: ${p.name.padEnd(14)} | Email: ${p.email.padEnd(24)} | Code: ${p.code}`);
  });
  console.log('\nCheck the scoreboard on the frontend at: /scoreboard');
  console.log('======================================================\n');
}

seed().catch(err => {
  console.error('Seeding error:', err);
  process.exit(1);
});
