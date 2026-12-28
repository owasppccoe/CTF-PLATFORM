import path from 'path';
import fs from 'fs';
import 'dotenv/config';
import { supabase } from '../src/lib/supabase';
import { sha256 } from '../src/lib/crypto';

const USER_COUNT = 100;

async function seedBenchmarkUsers() {
  console.log(`\n🚀 [Benchmark Seeder] Initializing seeding for ${USER_COUNT} users...`);

  // 1. Resolve event (prioritize FirstFlag CTF 2026, or active event)
  let { data: event } = await supabase
    .from('events')
    .select('id, name, status')
    .eq('name', 'FirstFlag CTF 2026')
    .maybeSingle();

  if (!event) {
    const { data: activeEv } = await supabase
      .from('events')
      .select('id, name, status')
      .eq('status', 'active')
      .limit(1)
      .maybeSingle();
    event = activeEv;
  }

  if (event) {
    if (event.status !== 'active') {
      console.log(`ℹ️ Setting event "${event.name}" (${event.id}) to active...`);
      await supabase.from('events').update({ status: 'active' }).eq('id', event.id);
      event.status = 'active';
    }
  } else {
    console.log('ℹ️ Creating a new active CTF event...');
    const startTime = new Date().toISOString();
    const endTime = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    const { data: newEvent, error: createError } = await supabase
      .from('events')
      .insert({
        name: 'Benchmark CTF 2026',
        description: 'Automated 100-user load testing event',
        start_time: startTime,
        end_time: endTime,
        status: 'active',
        scoreboard_visible: true,
      })
      .select()
      .single();

    if (createError || !newEvent) {
      console.error('❌ Failed to create event:', createError);
      process.exit(1);
    }
    event = newEvent;
  }

  // TypeScript narrowing guard — by this point event is always non-null
  if (!event) {
    console.error('❌ Could not resolve or create an event. Aborting.');
    process.exit(1);
  }

  const resolvedEvent = event; // non-null from here on

  console.log(`✅ Target event: "${resolvedEvent.name}" (${resolvedEvent.id})`);

  // 2. Prepare 100 benchmark players
  const playersToInsert: Array<{ email: string; name: string }> = [];
  const credentialRecords: Array<{ email: string; code: string; name: string }> = [];

  for (let i = 1; i <= USER_COUNT; i++) {
    const padded = String(i).padStart(3, '0');
    const email = `loaduser_${padded}@ctf.local`;
    const name = `LoadTester_${padded}`;
    const code = `BENCH_${padded}`;

    playersToInsert.push({ email, name });
    credentialRecords.push({ email, code, name });
  }

  // 3. Bulk upsert players in chunks of 50
  console.log(`📦 Upserting ${USER_COUNT} players into database...`);
  const BATCH_SIZE = 50;
  const playerMap = new Map<string, string>(); // email -> player_id

  for (let i = 0; i < playersToInsert.length; i += BATCH_SIZE) {
    const chunk = playersToInsert.slice(i, i + BATCH_SIZE);
    const { data: upserted, error: pError } = await supabase
      .from('players')
      .upsert(chunk, { onConflict: 'email' })
      .select('id, email');

    if (pError || !upserted) {
      console.error('❌ Error upserting players batch:', pError);
      process.exit(1);
    }

    upserted.forEach(p => playerMap.set(p.email, p.id));
  }

  console.log(`✅ Upserted ${playerMap.size} player records.`);

  // 4. Associate players with event in event_players
  console.log(`🔗 Registering players for event "${resolvedEvent.name}"...`);
  const eventPlayersToInsert = credentialRecords.map(c => {
    const playerId = playerMap.get(c.email);
    if (!playerId) {
      throw new Error(`Player ID not found for ${c.email}`);
    }
    const codeHash = sha256(c.code);
    return {
      event_id: resolvedEvent.id,
      player_id: playerId,
      code_hash: codeHash,
      access_code_plain: c.code,
      invited_at: new Date().toISOString(),
      revoked: false,
      active_session_id: null,
    };
  });

  for (let i = 0; i < eventPlayersToInsert.length; i += BATCH_SIZE) {
    const chunk = eventPlayersToInsert.slice(i, i + BATCH_SIZE);
    const { error: epError } = await supabase
      .from('event_players')
      .upsert(chunk, { onConflict: 'event_id,player_id' });

    if (epError) {
      console.error('❌ Error registering event players batch:', epError);
      process.exit(1);
    }
  }

  console.log(`✅ Successfully enrolled ${USER_COUNT} players in event.`);

  // 5. Export users.json into benchmark/ directory
  const benchmarkDir = path.resolve(__dirname, '../../benchmark');
  if (!fs.existsSync(benchmarkDir)) {
    fs.mkdirSync(benchmarkDir, { recursive: true });
  }

  const exportPath = path.join(benchmarkDir, 'users.json');
  const exportData = {
    generated_at: new Date().toISOString(),
    event_id: resolvedEvent.id,
    event_name: resolvedEvent.name,
    user_count: credentialRecords.length,
    users: credentialRecords,
  };

  fs.writeFileSync(exportPath, JSON.stringify(exportData, null, 2), 'utf-8');
  console.log(`📄 Exported benchmark credentials to: ${exportPath}`);
  console.log(`\n🎉 [Seeding Complete] Ready for Python load testing!\n`);
}

seedBenchmarkUsers().catch(err => {
  console.error('Fatal seeding error:', err);
  process.exit(1);
});
