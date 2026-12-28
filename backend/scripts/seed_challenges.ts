import 'dotenv/config';
import { supabase } from '../src/lib/supabase';
import { sha256 } from '../src/lib/crypto';

interface ChallengeDef {
  category: string;
  title: string;
  description: string;
  points: number;
  difficulty: 'easy' | 'medium' | 'hard';
  flag: string;
  flag_format_regex?: string;
}

const CHALLENGES_BY_CATEGORY: ChallengeDef[] = [
  // ── Web Exploitation ──────────────────────────────────────────────────────────
  {
    category: 'Web Exploitation',
    title: 'Source Code Secrets',
    description: 'The developer left something sensitive inside the HTML comments or client bundle. Can you find it?',
    points: 50,
    difficulty: 'easy',
    flag: 'CTF{c0mm3nts_4r3_n0t_pr1v4t3}',
  },
  {
    category: 'Web Exploitation',
    title: 'Cookie Monster',
    description: 'Inspect your session storage and HTTP cookies. An insecure auth cookie is granting admin privileges.',
    points: 100,
    difficulty: 'easy',
    flag: 'CTF{b4k1ng_c00k13s_l1k3_4_pr0}',
  },
  {
    category: 'Web Exploitation',
    title: 'SQLi Auth Bypass',
    description: "The login form accepts raw string interpolation in PostgreSQL. Craft a payload to login as 'admin'.",
    points: 150,
    difficulty: 'medium',
    flag: 'CTF{0r_1_3qu4ls_1_4uth_byp4ss}',
  },
  {
    category: 'Web Exploitation',
    title: 'SSRF Into the Cloud',
    description: 'The webhook tester accepts arbitrary URLs. Pivot through the internal metadata endpoint (169.254.169.254).',
    points: 300,
    difficulty: 'hard',
    flag: 'CTF{ssr1_cl0ud_m3t4d4t4_3xp0s3d}',
  },

  // ── Cryptography ─────────────────────────────────────────────────────────────
  {
    category: 'Cryptography',
    title: 'Caesar Revisited',
    description: 'A classic substitution cipher with a twist. Decrypt the ciphertext: "Gur synt vf PGS{ebg13_vf_abg_rapelcgvba}".',
    points: 50,
    difficulty: 'easy',
    flag: 'CTF{rot13_is_not_encryption}',
  },
  {
    category: 'Cryptography',
    title: 'Weak XOR Key',
    description: 'The stream cipher repeated a 1-byte XOR key over the entire plaintext message. Recover the key and decrypt.',
    points: 100,
    difficulty: 'easy',
    flag: 'CTF{x0r_brut3_f0rc3_succ3ss}',
  },
  {
    category: 'Cryptography',
    title: 'Small RSA Public Exponent',
    description: 'A message was encrypted using RSA with public exponent e=3 and no padding scheme. Perform a cube root attack.',
    points: 200,
    difficulty: 'medium',
    flag: 'CTF{cub3_r00t_m4th_4tt4ck}',
  },
  {
    category: 'Cryptography',
    title: 'Padding Oracle Disaster',
    description: 'An AES-CBC endpoint leaks PKCS#7 padding validation errors. Decrypt the ciphertext block by block.',
    points: 350,
    difficulty: 'hard',
    flag: 'CTF{cbc_p4dd1ng_0r4cl3_pwn}',
  },

  // ── Reverse Engineering ──────────────────────────────────────────────────────
  {
    category: 'Reverse Engineering',
    title: 'Strings Are Forever',
    description: 'A Linux ELF binary requires a secret password to print the flag. Have you checked its printable strings?',
    points: 50,
    difficulty: 'easy',
    flag: 'CTF{str1ngs_c0mm4nd_ftw}',
  },
  {
    category: 'Reverse Engineering',
    title: 'Anti-Debug Trap',
    description: 'The binary calls ptrace(PTRACE_TRACEME) to detect ptrace attach. Patch the instruction to bypass detection.',
    points: 150,
    difficulty: 'medium',
    flag: 'CTF{ptr4c3_byp4ss3d_cl34nly}',
  },
  {
    category: 'Reverse Engineering',
    title: 'Custom VM Bytecode',
    description: 'A miniature virtual machine executes custom bytecode instructions to verify the flag input.',
    points: 300,
    difficulty: 'hard',
    flag: 'CTF{d1s4ss3mbl1ng_cust0m_vm}',
  },

  // ── Forensics & OSINT ────────────────────────────────────────────────────────
  {
    category: 'Forensics',
    title: 'Hidden in Plain Pixels',
    description: 'An innocent PNG file hides an encrypted zip file inside its LSB (Least Significant Bits) color channels.',
    points: 100,
    difficulty: 'easy',
    flag: 'CTF{st3g4n0gr4phy_1n_p1x3ls}',
  },
  {
    category: 'Forensics',
    title: 'PCAP Exfiltration',
    description: 'A packet capture shows DNS tunneling. Extract all subdomains queried to recombine the exfiltrated base64 data.',
    points: 150,
    difficulty: 'medium',
    flag: 'CTF{dns_tunn3l_3xf1ltr4t10n}',
  },
  {
    category: 'Forensics',
    title: 'Memory Dump Analysis',
    description: 'Inspect a Volatility memory image to extract the bash command history of the compromised user.',
    points: 250,
    difficulty: 'hard',
    flag: 'CTF{v0l4t1l1ty_m3m_4n4lys1s}',
  },

  // ── Binary Exploitation (PWN) ────────────────────────────────────────────────
  {
    category: 'Binary Exploitation',
    title: 'Stack Overflow 101',
    description: 'A simple gets() call allows overwriting the local variable "authorized" on the stack from 0 to 1.',
    points: 100,
    difficulty: 'easy',
    flag: 'CTF{st4ck_sm4sh1ng_succ3ss}',
  },
  {
    category: 'Binary Exploitation',
    title: 'Ret2Win',
    description: 'Overwrite the return address on the stack to jump directly into the hidden win() function address.',
    points: 200,
    difficulty: 'medium',
    flag: 'CTF{r3t2w1n_c0ntr0l_fl0w}',
  },
  {
    category: 'Binary Exploitation',
    title: 'Format String Attack',
    description: 'Unchecked printf(user_input) enables arbitrary memory read and write using %x and %n format specifiers.',
    points: 300,
    difficulty: 'hard',
    flag: 'CTF{f0rm4t_str1ng_m3m_wr1t3}',
  },
];

async function main() {
  console.log('=== Seeding Challenges for "test1" Event ===');

  // 1. Locate the test1 event (by name case-insensitively, or fallback to any active event)
  let { data: event } = await supabase
    .from('events')
    .select('id, name, status')
    .ilike('name', '%test1%')
    .maybeSingle();

  if (!event) {
    // Try exact match or latest event
    const { data: latest } = await supabase
      .from('events')
      .select('id, name, status')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (latest) {
      event = latest;
      console.log(`Note: Event containing 'test1' not found, using latest event: "${event.name}" (${event.id})`);
    } else {
      // Create test1 event
      const { data: created, error } = await supabase
        .from('events')
        .insert({
          name: 'test1',
          description: 'Official test1 CTF competition',
          start_time: new Date().toISOString(),
          end_time: new Date(Date.now() + 7 * 86400 * 1000).toISOString(),
          status: 'active',
          scoreboard_visible: true,
        })
        .select('id, name, status')
        .single();

      if (error || !created) {
        console.error('Failed to create test1 event:', error);
        process.exit(1);
      }
      event = created;
      console.log(`Created new event "test1" (${event.id})`);
    }
  } else {
    console.log(`Found event: "${event.name}" (${event.id})`);
  }

  // 2. Ensure Categories exist for this event
  const categoryNames = Array.from(new Set(CHALLENGES_BY_CATEGORY.map(c => c.category)));
  const categoryMap = new Map<string, string>(); // name -> id

  for (const catName of categoryNames) {
    const { data: existing } = await supabase
      .from('categories')
      .select('id')
      .eq('event_id', event.id)
      .eq('name', catName)
      .maybeSingle();

    if (existing) {
      categoryMap.set(catName, existing.id);
    } else {
      const { data: inserted, error } = await supabase
        .from('categories')
        .insert({ event_id: event.id, name: catName })
        .select('id')
        .single();
      if (error || !inserted) {
        console.error(`Failed to create category ${catName}:`, error);
        continue;
      }
      categoryMap.set(catName, inserted.id);
    }
  }
  console.log(`Categories ready (${categoryMap.size}):`, Array.from(categoryMap.keys()).join(', '));

  // 3. Insert challenges and their flags
  let addedCount = 0;
  let updatedCount = 0;

  for (const item of CHALLENGES_BY_CATEGORY) {
    const categoryId = categoryMap.get(item.category);

    // Check if challenge already exists in this event by title
    const { data: existingChal } = await supabase
      .from('challenges')
      .select('id')
      .eq('event_id', event.id)
      .eq('title', item.title)
      .maybeSingle();

    let challengeId = existingChal?.id;

    if (!challengeId) {
      const { data: inserted, error } = await supabase
        .from('challenges')
        .insert({
          event_id: event.id,
          category_id: categoryId,
          title: item.title,
          description: item.description,
          points: item.points,
          difficulty: item.difficulty,
          visible: true,
        })
        .select('id')
        .single();

      if (error || !inserted) {
        console.error(`Error inserting ${item.title}:`, error);
        continue;
      }
      challengeId = inserted.id;
      addedCount++;
    } else {
      await supabase
        .from('challenges')
        .update({
          category_id: categoryId,
          description: item.description,
          points: item.points,
          difficulty: item.difficulty,
          visible: true,
        })
        .eq('id', challengeId);
      updatedCount++;
    }

    // Set or update flag
    const flagHash = sha256(item.flag.trim());
    await supabase.from('challenge_flags').upsert(
      {
        challenge_id: challengeId,
        flag_hash: flagHash,
        flag_format_regex: '^CTF\\{.*\\}$',
      },
      { onConflict: 'challenge_id' }
    );
  }

  console.log('\n================================================================');
  console.log(`✅ Finished Seeding Challenges for "${event.name}"!`);
  console.log(`   - Added:   ${addedCount} new challenge(s)`);
  console.log(`   - Updated: ${updatedCount} challenge(s)`);
  console.log(`   - Total in set: ${CHALLENGES_BY_CATEGORY.length} challenges across 5 categories`);
  console.log('================================================================');
  console.log('\nCategory Breakdown:');
  for (const catName of categoryNames) {
    const items = CHALLENGES_BY_CATEGORY.filter(c => c.category === catName);
    const totalPts = items.reduce((acc, c) => acc + c.points, 0);
    console.log(`📁 ${catName.padEnd(22)}: ${items.length} challenges | ${totalPts} pts total`);
    items.forEach(c => {
      console.log(`   - [${c.difficulty.toUpperCase().padEnd(6)}] ${c.title.padEnd(26)} (${c.points} pts) -> Flag: ${c.flag}`);
    });
  }
  console.log('================================================================\n');
}

main().catch(err => {
  console.error('Fatal error during challenge seeding:', err);
  process.exit(1);
});
