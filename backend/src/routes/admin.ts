import { Router, Response } from 'express';
import { z } from 'zod';
import { supabase } from '../lib/supabase';
import { requireAdminAuth, AdminRequest, logAdminAction } from '../middleware/adminAuth';
import { sha256, generateAccessCode } from '../lib/crypto';
import { parse as csvParse } from 'csv-parse/sync';
import { sendInviteEmail, sendTicketReplyEmail, isEmailConfigured } from '../services/emailService';
import { invalidateSessionCacheByEventPlayer } from '../middleware/auth';

const router = Router();

const MAX_IMPORT_ROWS = 1000;
const emailValidator = z.string().trim().toLowerCase().email();

function getFrontendBaseUrl(): string {
  const configured = process.env.FRONTEND_URL?.trim().replace(/\/+$/, '');
  if (configured) return configured;
  const firstAllowed = (process.env.ALLOWED_ORIGIN || '')
    .split(',')
    .map(o => o.trim().replace(/\/+$/, ''))
    .find(Boolean);
  return firstAllowed || 'http://localhost:5173';
}

function resolveSafeLoginUrl(candidate?: unknown): string {
  const fallback = `${getFrontendBaseUrl()}/login`;
  if (typeof candidate !== 'string' || !candidate.trim()) return fallback;
  try {
    const parsed = new URL(candidate.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return fallback;
    const allowedOrigins = (process.env.ALLOWED_ORIGIN || '')
      .split(',')
      .map(o => o.trim().replace(/\/+$/, ''))
      .filter(Boolean);
    const frontendBase = getFrontendBaseUrl();
    if (parsed.origin === new URL(frontendBase).origin || allowedOrigins.includes(parsed.origin)) {
      return parsed.toString();
    }
  } catch {
    // Fall back to configured frontend URL
  }
  return fallback;
}

const updateEventSchema = z.object({
  name: z.string().trim().min(1).max(255).optional(),
  description: z.string().max(4000).nullable().optional(),
  start_time: z.string().datetime().optional(),
  end_time: z.string().datetime().optional(),
  status: z.enum(['draft', 'active', 'paused', 'closed']).optional(),
  scoreboard_visible: z.boolean().optional(),
  scoreboard_frozen_at: z.string().datetime().nullable().optional(),
});

const importPlayersSchema = z.object({
  event_id: z.string().uuid(),
  csv_content: z.string().min(1),
  login_url: z.string().optional(),
  skip_existing: z.boolean().optional(),
});

const invitePlayerSchema = z.object({
  event_id: z.string().uuid(),
  email: emailValidator,
  name: z.string().trim().max(255).optional(),
  login_url: z.string().optional(),
});

const updateChallengeSchema = z.object({
  title: z.string().trim().min(1).max(255).optional(),
  description: z.string().max(10000).nullable().optional(),
  points: z.number().int().positive().optional(),
  difficulty: z.enum(['easy', 'medium', 'hard']).nullable().optional(),
  visible: z.boolean().optional(),
  max_attempts: z.number().int().positive().nullable().optional(),
  category_id: z.string().uuid().nullable().optional(),
  flag: z.string().trim().min(1).optional(),
  flag_format_regex: z.string().max(200).nullable().optional(),
});

const createCategorySchema = z.object({
  event_id: z.string().uuid(),
  name: z.string().trim().min(1).max(100),
});

const createAnnouncementSchema = z.object({
  event_id: z.string().uuid(),
  message: z.string().trim().min(1).max(2000),
});

const updateAnnouncementSchema = z.object({
  message: z.string().trim().min(1).max(2000),
});

const updateTicketSchema = z.object({
  status: z.enum(['open', 'in_progress', 'closed']),
});

const replyTicketSchema = z.object({
  message: z.string().trim().min(1).max(4000),
});

// ── Events ────────────────────────────────────────────────────────────────────

const uuidSchema = z.string().uuid();

const createEventSchema = z.object({
  name: z.string().trim().min(1).max(255),
  description: z.string().max(4000).optional(),
  start_time: z.string().datetime(),
  end_time: z.string().datetime(),
  scoreboard_visible: z.boolean().default(true),
}).refine(d => new Date(d.end_time).getTime() > new Date(d.start_time).getTime(), {
  message: 'end_time must be after start_time',
  path: ['end_time'],
});

router.get('/events', requireAdminAuth, async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const { data, error } = await supabase
      .from('events')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      console.error('[Admin Get Events DB Error]', error.message);
      res.status(500).json({ error: 'Failed to fetch events' });
      return;
    }
    res.json(data || []);
  } catch (err: any) {
    console.error('[Admin Get Events Error]', err);
    res.status(500).json({ error: 'Failed to fetch events' });
  }
});

router.post('/events', requireAdminAuth, async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const parsed = createEventSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: parsed.error.flatten() }); return; }

    const { data, error } = await supabase
      .from('events')
      .insert({ ...parsed.data, created_by: req.adminId, status: 'draft' })
      .select()
      .single();

    if (error) {
      console.error('[Admin Create Event DB Error]', error.message);
      res.status(500).json({ error: 'Failed to create event' });
      return;
    }
    await logAdminAction(req.adminId!, 'event.create', req.ip ?? req.socket.remoteAddress ?? '', { targetTable: 'events', targetId: data.id });
    res.status(201).json(data);
  } catch (err: any) {
    console.error('[Admin Create Event Error]', err);
    res.status(500).json({ error: 'Failed to create event' });
  }
});

router.patch('/events/:id', requireAdminAuth, async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const parsed = updateEventSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: parsed.error.flatten() }); return; }
    const updates = parsed.data;
    const { data, error } = await supabase
      .from('events').update(updates).eq('id', req.params.id).select().maybeSingle();

    if (error) {
      console.error('[Admin Update Event DB Error]', error.message);
      res.status(500).json({ error: 'Failed to update event' });
      return;
    }
    if (!data) { res.status(404).json({ error: 'Event not found' }); return; }

    await logAdminAction(req.adminId!, 'event.update', req.ip ?? req.socket.remoteAddress ?? '', { targetTable: 'events', targetId: req.params.id, metadata: updates });
    res.json(data);
  } catch (err: any) {
    console.error('[Admin Update Event Error]', err);
    res.status(500).json({ error: 'Failed to update event' });
  }
});

// ── Players ───────────────────────────────────────────────────────────────────

/**
 * GET /api/admin/stats — fast aggregated counts for admin dashboard
 */
router.get('/stats', requireAdminAuth, async (_req: AdminRequest, res: Response): Promise<void> => {
  try {
    const [
      { count: totalEvents },
      { count: activeEvents },
      { count: totalChallenges },
      { count: openTickets },
    ] = await Promise.all([
      supabase.from('events').select('*', { count: 'exact', head: true }),
      supabase.from('events').select('*', { count: 'exact', head: true }).in('status', ['active', 'paused']),
      supabase.from('challenges').select('*', { count: 'exact', head: true }),
      supabase.from('support_tickets').select('*', { count: 'exact', head: true }).eq('status', 'open'),
    ]);

    res.json({
      events: totalEvents ?? 0,
      active_events: activeEvents ?? 0,
      challenges: totalChallenges ?? 0,
      open_tickets: openTickets ?? 0,
    });
  } catch (err: any) {
    console.error('[Admin Stats Error]', err);
    res.status(500).json({ error: 'Failed to retrieve stats' });
  }
});

/**
 * POST /api/admin/players/import
 * Bulk CSV import: email,name header required.
 * Optimized with batching & bulk upsert (P1-A).
 */
router.post('/players/import', requireAdminAuth, async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const parsed = importPlayersSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid event_id and csv_content required' });
      return;
    }
    const { event_id, csv_content, login_url, skip_existing = true } = parsed.data;

    // Verify target event exists before creating player records
    const { data: targetEvent } = await supabase
      .from('events')
      .select('id, name')
      .eq('id', event_id)
      .maybeSingle();
    if (!targetEvent) {
      res.status(404).json({ error: 'Event not found' });
      return;
    }

    let rows: Array<{ email?: string; name?: string }>;
    try {
      rows = csvParse(csv_content, { columns: true, trim: true, skip_empty_lines: true });
    } catch {
      res.status(400).json({ error: 'Invalid CSV format. Expected columns: email, name' });
      return;
    }

    if (rows.length > MAX_IMPORT_ROWS) {
      res.status(400).json({ error: `CSV exceeds maximum of ${MAX_IMPORT_ROWS} rows per import` });
      return;
    }

    const results = { invited: 0, skipped: 0, errors: [] as string[] };
    const emailToName = new Map<string, string | null>();
    for (const r of rows) {
      const emailCheck = emailValidator.safeParse(r.email ?? '');
      if (!emailCheck.success) {
        if (r.email?.trim()) results.errors.push(`Invalid email skipped: ${r.email.trim()}`);
        continue;
      }
      emailToName.set(emailCheck.data, r.name ? r.name.trim().slice(0, 255) : null);
    }

    if (emailToName.size === 0) {
      res.json(results);
      return;
    }

    const playerRecords = Array.from(emailToName.entries()).map(([email, name]) => ({ email, name }));
    const emailQueue: Array<{ to: string; playerName: string; accessCode: string }> = [];

    // Batch upsert players in chunks of 50
    const BATCH_SIZE = 50;
    for (let i = 0; i < playerRecords.length; i += BATCH_SIZE) {
      const chunk = playerRecords.slice(i, i + BATCH_SIZE);
      const { data: upsertedPlayers, error: pError } = await supabase
        .from('players')
        .upsert(chunk, { onConflict: 'email' })
        .select('id, email, name');

      if (pError || !upsertedPlayers) {
        console.error('[Bulk Import Players Error]', pError?.message);
        results.errors.push('Batch upsert players failed');
        continue;
      }

      let playersToEnroll = upsertedPlayers;
      if (skip_existing) {
        const playerIds = upsertedPlayers.map(p => p.id);
        const { data: existingEps } = await supabase
          .from('event_players')
          .select('player_id')
          .eq('event_id', event_id)
          .in('player_id', playerIds);
        const existingSet = new Set((existingEps || []).map((ep: any) => ep.player_id));
        results.skipped += existingSet.size;
        playersToEnroll = upsertedPlayers.filter(p => !existingSet.has(p.id));
      }

      if (playersToEnroll.length === 0) continue;

      const now = new Date().toISOString();
      const epRecords = playersToEnroll.map(p => {
        const code = generateAccessCode();
        const codeHash = sha256(code);
        emailQueue.push({
          to: p.email,
          playerName: p.name || p.email,
          accessCode: code,
        });
        return {
          event_id,
          player_id: p.id,
          code_hash: codeHash,
          access_code_plain: code,
          invited_at: now,
        };
      });

      const { error: epError } = await supabase
        .from('event_players')
        .upsert(epRecords, { onConflict: 'event_id,player_id' });

      if (epError) {
        console.error('[Bulk Import Enroll Error]', epError.message);
        results.errors.push('Batch register event players failed');
      } else {
        results.invited += epRecords.length;
      }
    }

    // Send emails in background only if email provider is configured
    if (emailQueue.length > 0 && isEmailConfigured()) {
      const eventName = targetEvent.name || 'CTF Competition';
      const resolvedLoginUrl = resolveSafeLoginUrl(login_url);

      Promise.allSettled(
        emailQueue.map(item =>
          sendInviteEmail({
            to: item.to,
            playerName: item.playerName,
            eventName,
            accessCode: item.accessCode,
            loginUrl: resolvedLoginUrl,
          })
        )
      ).catch(err => console.error('[Bulk Email Error]', err));
    }

    await logAdminAction(req.adminId!, 'players.import', req.ip ?? req.socket.remoteAddress ?? '', {
      targetTable: 'event_players',
      metadata: { event_id, invited: results.invited, skipped: results.skipped, errors: results.errors.length },
    });

    res.json(results);
  } catch (err: any) {
    console.error('[Admin Bulk Import Error]', err);
    res.status(500).json({ error: 'Bulk import failed' });
  }
});

/**
 * POST /api/admin/players/invite — single player invite
 */
router.post('/players/invite', requireAdminAuth, async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const parsed = invitePlayerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid event_id and email required' });
      return;
    }
    const { event_id, email: cleanEmail, name, login_url } = parsed.data;
    if (!uuidSchema.safeParse(event_id).success) {
      res.status(400).json({ error: 'Invalid event_id' });
      return;
    }
    const cleanName = name || null;

    const { data: player, error: pError } = await supabase
      .from('players')
      .upsert({ email: cleanEmail, name: cleanName }, { onConflict: 'email' })
      .select('id, email, name')
      .single();

    if (pError || !player) { res.status(500).json({ error: 'Failed to upsert player' }); return; }

    const code = generateAccessCode();
    const codeHash = sha256(code);

    const { error: epError } = await supabase.from('event_players').upsert({
      event_id,
      player_id: player.id,
      code_hash: codeHash,
      access_code_plain: code,
      invited_at: new Date().toISOString(),
    }, { onConflict: 'event_id,player_id' });

    if (epError) { res.status(500).json({ error: 'Failed to associate player with event' }); return; }

    // Send invite email in background if configured
    if (isEmailConfigured()) {
      const { data: eventData } = await supabase.from('events').select('name').eq('id', event_id).maybeSingle();
      const eventName = eventData?.name || 'CTF Competition';
      const resolvedLoginUrl = resolveSafeLoginUrl(login_url);

      sendInviteEmail({
        to: cleanEmail,
        playerName: cleanName || cleanEmail,
        eventName,
        accessCode: code,
        loginUrl: resolvedLoginUrl,
      }).catch(err => console.warn('[Player Invite Email Warning]', err));
    }

    await logAdminAction(req.adminId!, 'player.invite', req.ip ?? req.socket.remoteAddress ?? '', { targetTable: 'event_players', metadata: { event_id, email: cleanEmail } });
    res.status(201).json({ message: 'Player added successfully', access_code: code });
  } catch (err: any) {
    console.error('[Admin Player Invite Error]', err);
    res.status(500).json({ error: 'Failed to invite player' });
  }
});

/**
 * GET /api/admin/events/:event_id/players — list players with login status
 */
router.get('/events/:event_id/players', requireAdminAuth, async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const { limit, offset } = req.query;
    let query = supabase
      .from('event_players')
      .select(`id, code_hash, access_code_plain, revoked, invited_at, used_at, last_login_at, active_session_id, players(id, email, name, global_banned)`)
      .eq('event_id', req.params.event_id)
      .order('invited_at', { ascending: false });

    if (limit && !isNaN(Number(limit))) {
      const l = Number(limit);
      const o = offset && !isNaN(Number(offset)) ? Number(offset) : 0;
      query = query.range(o, o + l - 1);
    }

    const { data, error } = await query;

    if (error) {
      console.error('[Admin Get Players DB Error]', error.message);
      res.status(500).json({ error: 'Failed to list players' });
      return;
    }

    const mapped = (data || []).map((ep: any) => {
      // Prioritize access_code_plain, fallback to legacy code_hash split
      let accessCode = ep.access_code_plain || null;
      if (!accessCode && ep.code_hash && ep.code_hash.includes(':')) {
        accessCode = ep.code_hash.split(':')[0];
      }
      const { code_hash, access_code_plain, ...rest } = ep;
      return {
        ...rest,
        access_code: accessCode,
      };
    });

    res.json(mapped);
  } catch (err: any) {
    console.error('[Admin Get Players Error]', err);
    res.status(500).json({ error: 'Failed to list players' });
  }
});

/**
 * POST /api/admin/players/:event_player_id/revoke
 */
router.post('/players/:event_player_id/revoke', requireAdminAuth, async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const { event_player_id } = req.params;
    const { data: ep } = await supabase.from('event_players').select('active_session_id').eq('id', event_player_id).maybeSingle();
    if (ep?.active_session_id) {
      await supabase.from('sessions').update({ revoked: true, revoked_reason: 'admin_reset' }).eq('id', ep.active_session_id);
      invalidateSessionCacheByEventPlayer(event_player_id);
    }
    await supabase.from('event_players').update({ revoked: true, active_session_id: null }).eq('id', event_player_id);
    await logAdminAction(req.adminId!, 'player.revoke', req.ip ?? req.socket.remoteAddress ?? '', { targetTable: 'event_players', targetId: event_player_id });
    res.json({ message: 'Player access revoked' });
  } catch (err: any) {
    console.error('[Admin Revoke Error]', err);
    res.status(500).json({ error: 'Failed to revoke player access' });
  }
});

/**
 * POST /api/admin/players/:event_player_id/restore
 */
router.post('/players/:event_player_id/restore', requireAdminAuth, async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const { event_player_id } = req.params;
    await supabase.from('event_players').update({ revoked: false }).eq('id', event_player_id);
    await logAdminAction(req.adminId!, 'player.restore', req.ip ?? req.socket.remoteAddress ?? '', { targetTable: 'event_players', targetId: event_player_id });
    res.json({ message: 'Player access restored' });
  } catch (err: any) {
    console.error('[Admin Restore Error]', err);
    res.status(500).json({ error: 'Failed to restore player access' });
  }
});

/**
 * POST /api/admin/players/:event_player_id/reset-session
 */
router.post('/players/:event_player_id/reset-session', requireAdminAuth, async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const { event_player_id } = req.params;
    const { data: ep } = await supabase.from('event_players').select('active_session_id').eq('id', event_player_id).maybeSingle();
    if (ep?.active_session_id) {
      await supabase.from('sessions').update({ revoked: true, revoked_reason: 'admin_reset' }).eq('id', ep.active_session_id);
    }
    invalidateSessionCacheByEventPlayer(event_player_id);
    await supabase.from('event_players').update({ active_session_id: null }).eq('id', event_player_id);
    await logAdminAction(req.adminId!, 'player.reset_session', req.ip ?? req.socket.remoteAddress ?? '', { targetTable: 'event_players', targetId: event_player_id });
    res.json({ message: 'Session reset. Player can log in again.' });
  } catch (err: any) {
    console.error('[Admin Reset Session Error]', err);
    res.status(500).json({ error: 'Failed to reset player session' });
  }
});

/**
 * POST /api/admin/events/:event_id/players/generate-codes
 * Generates access codes for all players missing one in the event, or forces all if { force_all: true }.
 */
router.post('/events/:event_id/players/generate-codes', requireAdminAuth, async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const { event_id } = req.params;
    const { force_all } = req.body || {};

    const { data: eventPlayers, error: fetchErr } = await supabase
      .from('event_players')
      .select('id, player_id, access_code_plain, code_hash, invited_at')
      .eq('event_id', event_id);

    if (fetchErr) {
      res.status(500).json({ error: fetchErr.message });
      return;
    }

    if (!eventPlayers || eventPlayers.length === 0) {
      res.json({ message: 'No players found for this event', updated: 0 });
      return;
    }

    const toUpdate = eventPlayers.filter((ep: any) => {
      if (force_all) return true;
      const hasPlain = ep.access_code_plain && ep.access_code_plain.trim().length > 0;
      const hasColon = ep.code_hash && ep.code_hash.includes(':');
      return !hasPlain && !hasColon;
    });

    if (toUpdate.length === 0) {
      res.json({ message: 'All players already have access codes', updated: 0 });
      return;
    }

    let updatedCount = 0;
    let failedCount = 0;
    const now = new Date().toISOString();
    const BATCH_SIZE = 20;
    for (let i = 0; i < toUpdate.length; i += BATCH_SIZE) {
      const batch = toUpdate.slice(i, i + BATCH_SIZE);
      const batchResults = await Promise.allSettled(
        batch.map(async (ep: any) => {
          const code = generateAccessCode(12);
          const codeHash = sha256(code);
          const { error: updErr } = await supabase
            .from('event_players')
            .update({
              access_code_plain: code,
              code_hash: codeHash,
              invited_at: ep.invited_at || now,
            })
            .eq('id', ep.id);
          if (updErr) throw updErr;
        })
      );
      for (const r of batchResults) {
        if (r.status === 'fulfilled') updatedCount++;
        else failedCount++;
      }
    }

    await logAdminAction(req.adminId!, 'players.generate_codes', req.ip ?? req.socket.remoteAddress ?? '', {
      targetTable: 'event_players',
      metadata: { event_id, updated: updatedCount, failed: failedCount, force_all: !!force_all },
    });

    res.json({
      message: `Generated access codes for ${updatedCount} player(s)${failedCount ? ` (${failedCount} failed)` : ''}`,
      updated: updatedCount,
      failed: failedCount,
    });
  } catch (err: any) {
    console.error('[Admin Generate Codes Error]', err);
    res.status(500).json({ error: 'Failed to generate access codes' });
  }
});

/**
 * POST /api/admin/players/:event_player_id/regenerate-code
 * Regenerates the access code for a single player enrollment.
 */
router.post('/players/:event_player_id/regenerate-code', requireAdminAuth, async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const { event_player_id } = req.params;
    const code = generateAccessCode(12);
    const codeHash = sha256(code);

    const { data: ep, error: epFetchErr } = await supabase
      .from('event_players')
      .select('active_session_id')
      .eq('id', event_player_id)
      .maybeSingle();

    if (epFetchErr) {
      res.status(500).json({ error: epFetchErr.message });
      return;
    }

    if (ep?.active_session_id) {
      await supabase.from('sessions').update({ revoked: true, revoked_reason: 'code_regenerated' }).eq('id', ep.active_session_id);
      invalidateSessionCacheByEventPlayer(event_player_id);
    }

    const { error: updErr } = await supabase
      .from('event_players')
      .update({
        access_code_plain: code,
        code_hash: codeHash,
        active_session_id: null,
      })
      .eq('id', event_player_id);

    if (updErr) {
      res.status(500).json({ error: updErr.message });
      return;
    }

    await logAdminAction(req.adminId!, 'player.regenerate_code', req.ip ?? req.socket.remoteAddress ?? '', {
      targetTable: 'event_players',
      targetId: event_player_id,
      metadata: { regenerated: true },
    });

    res.json({
      message: 'Access code regenerated successfully',
      access_code: code,
    });
  } catch (err: any) {
    console.error('[Admin Regenerate Code Error]', err);
    res.status(500).json({ error: 'Failed to regenerate code' });
  }
});

// ── Challenges ────────────────────────────────────────────────────────────────

router.get('/challenges', requireAdminAuth, async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const { event_id } = req.query;
    let query = supabase.from('challenges').select('*, categories(name), challenge_flags(flag_hash, flag_format_regex), challenge_files(*)');
    if (event_id) query = query.eq('event_id', event_id as string);
    const { data, error } = await query.order('created_at', { ascending: false });
    if (error) {
      console.error('[Admin Get Challenges DB Error]', error.message);
      res.status(500).json({ error: 'Failed to fetch challenges' });
      return;
    }

    const challengesList = data || [];

    // Fetch correct solve counts for all challenges
    let solvesQuery = supabase.from('submissions').select('challenge_id').eq('is_correct', true);
    if (event_id) solvesQuery = solvesQuery.eq('event_id', event_id as string);
    const { data: solvesData } = await solvesQuery;

    const solveCounts: Record<string, number> = {};
    (solvesData || []).forEach((s: any) => {
      solveCounts[s.challenge_id] = (solveCounts[s.challenge_id] || 0) + 1;
    });

    const enriched = challengesList.map((ch: any) => ({
      ...ch,
      solves_count: solveCounts[ch.id] || 0,
    }));

    res.json(enriched);
  } catch (err: any) {
    console.error('[Admin Get Challenges Error]', err);
    res.status(500).json({ error: 'Failed to fetch challenges' });
  }
});

/**
 * GET /api/admin/challenges/:id/solves — detailed list of players who solved this challenge
 */
router.get('/challenges/:id/solves', requireAdminAuth, async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const { data, error } = await supabase
      .from('submissions')
      .select('id, submitted_at, player_id, players(id, name, email)')
      .eq('challenge_id', id)
      .eq('is_correct', true)
      .order('submitted_at', { ascending: true });

    if (error) {
      console.error('[Admin Get Challenge Solves DB Error]', error.message);
      res.status(500).json({ error: 'Failed to fetch challenge solves' });
      return;
    }

    res.json(data || []);
  } catch (err: any) {
    console.error('[Admin Get Challenge Solves Error]', err);
    res.status(500).json({ error: 'Failed to fetch challenge solves' });
  }
});

const challengeSchema = z.object({
  event_id: z.string().uuid(),
  category_id: z.string().uuid().optional(),
  title: z.string().trim().min(1),
  description: z.string().optional(),
  points: z.number().int().positive(),
  difficulty: z.enum(['easy','medium','hard']).optional(),
  visible: z.boolean().default(false),
  max_attempts: z.number().int().positive().nullable().optional(),
  flag: z.string().trim().min(1).optional(),
  flag_format_regex: z.string().optional(),
});

router.post('/challenges', requireAdminAuth, async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const parsed = challengeSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: parsed.error.flatten() }); return; }
    const { flag, flag_format_regex, ...challengeData } = parsed.data;

    // Validate regex if provided
    if (flag_format_regex) {
      try {
        new RegExp(flag_format_regex);
      } catch {
        res.status(400).json({ error: 'Invalid regular expression format' });
        return;
      }
    }

    const { data: challenge, error } = await supabase
      .from('challenges').insert(challengeData).select().single();
    if (error || !challenge) { res.status(500).json({ error: 'Failed to create challenge' }); return; }

    if (flag) {
      const { sha256: sha } = await import('../lib/crypto');
      await supabase.from('challenge_flags').insert({
        challenge_id: challenge.id,
        flag_hash: sha(flag.trim()),
        flag_format_regex: flag_format_regex ?? null,
      });
    }

    await logAdminAction(req.adminId!, 'challenge.create', req.ip ?? req.socket.remoteAddress ?? '', { targetTable: 'challenges', targetId: challenge.id });
    res.status(201).json(challenge);
  } catch (err: any) {
    console.error('[Admin Create Challenge Error]', err);
    res.status(500).json({ error: 'Failed to create challenge' });
  }
});

router.patch('/challenges/:id', requireAdminAuth, async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const parsed = updateChallengeSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: parsed.error.flatten() }); return; }
    const { flag, flag_format_regex, ...rest } = parsed.data;
    const updates: Record<string, unknown> = { ...rest, updated_at: new Date().toISOString() };

    if (flag_format_regex !== undefined && flag_format_regex !== null) {
      try {
        new RegExp(flag_format_regex);
      } catch {
        res.status(400).json({ error: 'Invalid regular expression format' });
        return;
      }
    }

    const { data: updated, error } = await supabase
      .from('challenges')
      .update(updates)
      .eq('id', req.params.id)
      .select('id')
      .maybeSingle();
    if (error) {
      console.error('[Admin Update Challenge DB Error]', error.message);
      res.status(500).json({ error: 'Failed to update challenge' });
      return;
    }
    if (!updated) {
      res.status(404).json({ error: 'Challenge not found' });
      return;
    }

    if (flag) {
      await supabase.from('challenge_flags').upsert({
        challenge_id: req.params.id,
        flag_hash: sha256(flag.trim()),
        flag_format_regex: flag_format_regex ?? null,
      }, { onConflict: 'challenge_id' });
    }

    await logAdminAction(req.adminId!, 'challenge.update', req.ip ?? req.socket.remoteAddress ?? '', { targetTable: 'challenges', targetId: req.params.id });
    res.json({ message: 'Challenge updated successfully' });
  } catch (err: any) {
    console.error('[Admin Update Challenge Error]', err);
    res.status(500).json({ error: 'Failed to update challenge' });
  }
});

router.delete('/challenges/:id', requireAdminAuth, async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const { data: deleted, error } = await supabase
      .from('challenges')
      .delete()
      .eq('id', req.params.id)
      .select('id')
      .maybeSingle();
    if (error) {
      console.error('[Admin Delete Challenge DB Error]', error.message);
      res.status(500).json({ error: 'Failed to delete challenge' });
      return;
    }
    if (!deleted) {
      res.status(404).json({ error: 'Challenge not found' });
      return;
    }
    await logAdminAction(req.adminId!, 'challenge.delete', req.ip ?? req.socket.remoteAddress ?? '', { targetTable: 'challenges', targetId: req.params.id });
    res.json({ message: 'Challenge deleted successfully' });
  } catch (err: any) {
    console.error('[Admin Delete Challenge Error]', err);
    res.status(500).json({ error: 'Failed to delete challenge' });
  }
});

// ── Categories ────────────────────────────────────────────────────────────────

router.get('/categories', requireAdminAuth, async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const { event_id } = req.query;
    let query = supabase.from('categories').select('*');
    if (event_id) query = query.eq('event_id', event_id as string);
    const { data, error } = await query;
    if (error) {
      console.error('[Admin Get Categories DB Error]', error.message);
      res.status(500).json({ error: 'Failed to load categories' });
      return;
    }
    res.json(data ?? []);
  } catch (err: any) {
    console.error('[Admin Get Categories Error]', err);
    res.status(500).json({ error: 'Failed to load categories' });
  }
});

router.post('/categories', requireAdminAuth, async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const parsed = createCategorySchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Valid event_id and name required' }); return; }
    const { data, error } = await supabase
      .from('categories')
      .insert({ event_id: parsed.data.event_id, name: parsed.data.name })
      .select()
      .single();
    if (error) {
      if ((error as any).code === '23505') {
        res.status(409).json({ error: 'Category already exists for this event' });
        return;
      }
      console.error('[Admin Create Category DB Error]', error.message);
      res.status(500).json({ error: 'Failed to create category' });
      return;
    }
    await logAdminAction(req.adminId!, 'category.create', req.ip ?? req.socket.remoteAddress ?? '', { targetTable: 'categories', targetId: data.id });
    res.status(201).json(data);
  } catch (err: any) {
    console.error('[Admin Create Category Error]', err);
    res.status(500).json({ error: 'Failed to create category' });
  }
});

// ── Scoreboard (admin — bypasses freeze/visibility) ────────────────────────

router.get('/scoreboard/:event_id', requireAdminAuth, async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const { data, error } = await supabase
      .from('scoreboard_cache')
      .select('*, players(name, email)')
      .eq('event_id', req.params.event_id)
      .order('total_points', { ascending: false })
      .order('last_correct_at', { ascending: true });
    if (error) {
      console.error('[Admin Get Scoreboard DB Error]', error.message);
      res.status(500).json({ error: 'Failed to retrieve scoreboard data' });
      return;
    }
    res.json(data || []);
  } catch (err: any) {
    console.error('[Admin Get Scoreboard Error]', err);
    res.status(500).json({ error: 'Failed to retrieve scoreboard data' });
  }
});

// ── Audit Log ─────────────────────────────────────────────────────────────────

router.get('/audit', requireAdminAuth, async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const { admin_id, action, limit = '50', offset = '0' } = req.query;
    const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 100);
    const safeOffset = Math.max(Number(offset) || 0, 0);

    let query = supabase.from('admin_audit_log')
      .select('*, admins(email)')
      .order('created_at', { ascending: false })
      .range(safeOffset, safeOffset + safeLimit - 1);

    if (admin_id) query = query.eq('admin_id', admin_id as string);
    if (action) {
      const sanitized = String(action).replace(/[%_,]/g, '');
      if (sanitized) query = query.ilike('action', `%${sanitized}%`);
    }

    const { data, error } = await query;
    if (error) {
      console.error('[Admin Get Audit DB Error]', error.message);
      res.status(500).json({ error: 'Failed to fetch audit log' });
      return;
    }
    res.json(data || []);
  } catch (err: any) {
    console.error('[Admin Get Audit Error]', err);
    res.status(500).json({ error: 'Failed to fetch audit log' });
  }
});

// ── Announcements ─────────────────────────────────────────────────────────────

router.post('/announcements', requireAdminAuth, async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const parsed = createAnnouncementSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Valid event_id and message required' }); return; }
    const { data, error } = await supabase.from('announcements')
      .insert({ event_id: parsed.data.event_id, message: parsed.data.message, created_by: req.adminId })
      .select().single();
    if (error) {
      console.error('[Admin Create Announcement DB Error]', error.message);
      res.status(500).json({ error: 'Failed to broadcast announcement' });
      return;
    }
    await logAdminAction(req.adminId!, 'announcement.create', req.ip ?? req.socket.remoteAddress ?? '', { targetId: data.id });
    res.status(201).json(data);
  } catch (err: any) {
    console.error('[Admin Create Announcement Error]', err);
    res.status(500).json({ error: 'Failed to broadcast announcement' });
  }
});

router.get('/announcements/:event_id', requireAdminAuth, async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const { data, error } = await supabase
      .from('announcements')
      .select('id, message, created_at')
      .eq('event_id', req.params.event_id)
      .order('created_at', { ascending: false });
    if (error) {
      console.error('[Admin Get Announcements DB Error]', error.message);
      res.status(500).json({ error: 'Failed to fetch announcements' });
      return;
    }
    res.json(data || []);
  } catch (err: any) {
    console.error('[Admin Get Announcements Error]', err);
    res.status(500).json({ error: 'Failed to fetch announcements' });
  }
});

router.patch('/announcements/:id', requireAdminAuth, async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const parsed = updateAnnouncementSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Valid message is required' }); return; }

    const { data, error } = await supabase.from('announcements')
      .update({ message: parsed.data.message })
      .eq('id', id)
      .select()
      .maybeSingle();

    if (error) {
      console.error('[Admin Update Announcement DB Error]', error.message);
      res.status(500).json({ error: 'Failed to update announcement' });
      return;
    }
    if (!data) { res.status(404).json({ error: 'Announcement not found' }); return; }

    await logAdminAction(req.adminId!, 'announcement.update', req.ip ?? req.socket.remoteAddress ?? '', { targetId: id });
    res.json(data);
  } catch (err: any) {
    console.error('[Admin Update Announcement Error]', err);
    res.status(500).json({ error: 'Failed to update announcement' });
  }
});

router.delete('/announcements/:id', requireAdminAuth, async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const { data: deleted, error } = await supabase.from('announcements')
      .delete()
      .eq('id', id)
      .select('id')
      .maybeSingle();

    if (error) {
      console.error('[Admin Delete Announcement DB Error]', error.message);
      res.status(500).json({ error: 'Failed to delete announcement' });
      return;
    }
    if (!deleted) { res.status(404).json({ error: 'Announcement not found' }); return; }
    await logAdminAction(req.adminId!, 'announcement.delete', req.ip ?? req.socket.remoteAddress ?? '', { targetId: id });
    res.json({ message: 'Announcement deleted' });
  } catch (err: any) {
    console.error('[Admin Delete Announcement Error]', err);
    res.status(500).json({ error: 'Failed to delete announcement' });
  }
});

// ── Support Tickets ───────────────────────────────────────────────────────────

router.get('/support/tickets', requireAdminAuth, async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const { event_id, status, limit, offset } = req.query;
    let query = supabase.from('support_tickets')
      .select('*, players(name, email), ticket_replies(*)')
      .order('created_at', { ascending: false });
    if (event_id) query = query.eq('event_id', event_id as string);
    if (status) query = query.eq('status', status as string);
    if (limit && !isNaN(Number(limit))) {
      const l = Math.min(Math.max(Number(limit), 1), 100);
      const o = offset && !isNaN(Number(offset)) ? Math.max(Number(offset), 0) : 0;
      query = query.range(o, o + l - 1);
    }
    const { data, error } = await query;
    if (error) {
      console.error('[Admin Get Tickets DB Error]', error.message);
      res.status(500).json({ error: 'Failed to retrieve support tickets' });
      return;
    }
    res.json(data || []);
  } catch (err: any) {
    console.error('[Admin Get Tickets Error]', err);
    res.status(500).json({ error: 'Failed to retrieve support tickets' });
  }
});

router.patch('/support/tickets/:id', requireAdminAuth, async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const parsed = updateTicketSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid ticket status' }); return; }
    const updates: Record<string, unknown> = { status: parsed.data.status };
    if (parsed.data.status === 'closed') updates.resolved_at = new Date().toISOString();
    const { data: updated, error } = await supabase
      .from('support_tickets')
      .update(updates)
      .eq('id', req.params.id)
      .select('id')
      .maybeSingle();
    if (error) {
      console.error('[Admin Update Ticket DB Error]', error.message);
      res.status(500).json({ error: 'Failed to update ticket' });
      return;
    }
    if (!updated) { res.status(404).json({ error: 'Ticket not found' }); return; }
    await logAdminAction(req.adminId!, 'ticket.update', req.ip ?? req.socket.remoteAddress ?? '', {
      targetTable: 'support_tickets',
      targetId: req.params.id,
      metadata: { status: parsed.data.status },
    });
    res.json({ message: 'Ticket updated' });
  } catch (err: any) {
    console.error('[Admin Update Ticket Error]', err);
    res.status(500).json({ error: 'Failed to update ticket' });
  }
});

router.post('/support/tickets/:id/reply', requireAdminAuth, async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const parsed = replyTicketSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Message is required' }); return; }
    const { message } = parsed.data;

    const { data: ticket, error: tErr } = await supabase
      .from('support_tickets')
      .select('id, subject, status, players(name, email)')
      .eq('id', req.params.id)
      .maybeSingle();
    if (tErr || !ticket) { res.status(404).json({ error: 'Ticket not found' }); return; }

    const { data, error } = await supabase.from('ticket_replies')
      .insert({ ticket_id: req.params.id, sender_type: 'admin', message })
      .select().single();
    if (error) {
      console.error('[Admin Ticket Reply DB Error]', error.message);
      res.status(500).json({ error: 'Failed to record reply' });
      return;
    }
    // Auto-move ticket to in_progress when admin replies
    await supabase.from('support_tickets').update({ status: 'in_progress' }).eq('id', req.params.id).eq('status', 'open');

    // Best-effort email notification when configured
    const player = (ticket as any).players;
    if (isEmailConfigured() && player?.email) {
      sendTicketReplyEmail({
        to: player.email,
        playerName: player.name || player.email,
        ticketSubject: ticket.subject || 'Support Ticket',
        replyMessage: message,
        platformUrl: getFrontendBaseUrl(),
      }).catch(err => console.warn('[Ticket Reply Email Warning]', err));
    }

    await logAdminAction(req.adminId!, 'ticket.reply', req.ip ?? req.socket.remoteAddress ?? '', {
      targetTable: 'support_tickets',
      targetId: req.params.id,
    });
    res.status(201).json(data);
  } catch (err: any) {
    console.error('[Admin Ticket Reply Error]', err);
    res.status(500).json({ error: 'Failed to record reply' });
  }
});

export default router;
