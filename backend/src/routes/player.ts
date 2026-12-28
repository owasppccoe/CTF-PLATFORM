import { Router, Response } from 'express';
import { z } from 'zod';
import { requirePlayerAuth, AuthRequest } from '../middleware/auth';
import { ticketCreationLimiter } from '../middleware/rateLimiter';
import { supabase } from '../lib/supabase';

const router = Router();

const createTicketSchema = z.object({
  subject: z.string().trim().min(1).max(255),
  message: z.string().trim().min(1).max(4000),
});

const ticketReplySchema = z.object({
  message: z.string().trim().min(1).max(4000),
});

const reactionSchema = z.object({
  challenge_id: z.string().uuid(),
  reaction: z.enum(['like', 'dislike']),
});

/**
 * GET /api/me — get current authenticated player details
 */
router.get('/me', requirePlayerAuth, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { data: player, error } = await supabase
      .from('players')
      .select('id, name, email')
      .eq('id', req.playerId!)
      .maybeSingle();

    if (error) {
      res.status(500).json({ error: 'Failed to fetch player profile' });
      return;
    }

    res.json({
      playerId: req.playerId,
      eventId: req.eventId,
      playerName: player?.name ?? 'Operative',
      email: player?.email ?? '',
    });
  } catch (err: any) {
    console.error('[Get /me Error]', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * GET /api/event-status — returns the current event's status for the player
 */
router.get('/event-status', requirePlayerAuth, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { data: event, error } = await supabase
      .from('events')
      .select('id, name, status, start_time, end_time')
      .eq('id', req.eventId!)
      .maybeSingle();

    if (error || !event) {
      res.status(404).json({ error: 'Event not found' });
      return;
    }

    res.json({ status: event.status, name: event.name, start_time: event.start_time, end_time: event.end_time });
  } catch (err: any) {
    console.error('[Get Event Status Error]', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * GET /api/dashboard — composite endpoint returning player profile, event, challenges, announcements, and scoreboard
 */
router.get('/dashboard', requirePlayerAuth, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const [playerRes, eventRes, challengesRes, solvesRes, announcementsRes] = await Promise.all([
      supabase.from('players').select('id, name, email').eq('id', req.playerId!).maybeSingle(),
      supabase.from('events').select('id, name, status, start_time, end_time, scoreboard_visible, scoreboard_frozen_at').eq('id', req.eventId!).maybeSingle(),
      supabase.from('challenges_public').select('*').eq('event_id', req.eventId!),
      supabase.from('submissions').select('challenge_id, submitted_at').eq('event_id', req.eventId!).eq('player_id', req.playerId!).eq('is_correct', true),
      supabase.from('announcements').select('id, message, created_at').eq('event_id', req.eventId!).order('created_at', { ascending: false }),
    ]);

    if (!eventRes.data || eventRes.data.status === 'draft') {
      res.status(403).json({ error: 'Event is not currently active' });
      return;
    }

    const scoreboardVisible = eventRes.data.scoreboard_visible ?? true;
    let scores: any[] = [];
    if (scoreboardVisible) {
      let sbQuery = supabase
        .from('scoreboard_cache')
        .select('player_id, total_points, challenges_solved, last_correct_at, players(name)')
        .eq('event_id', req.eventId!)
        .order('total_points', { ascending: false })
        .order('last_correct_at', { ascending: true });

      if (eventRes.data.scoreboard_frozen_at) {
        sbQuery = sbQuery.lte('updated_at', eventRes.data.scoreboard_frozen_at);
      }
      const { data: sbData } = await sbQuery;
      scores = sbData || [];
    }

    const solvedMap = new Map<string, string>();
    (solvesRes.data || []).forEach((s: any) => {
      if (!solvedMap.has(s.challenge_id)) {
        solvedMap.set(s.challenge_id, s.submitted_at);
      }
    });

    const challenges = (challengesRes.data || []).map((c: any) => ({
      ...c,
      solved: solvedMap.has(c.id),
      solved_at: solvedMap.get(c.id) ?? null,
    }));

    const rankIdx = scoreboardVisible ? scores.findIndex((s: any) => s.player_id === req.playerId!) : -1;
    const userRank = rankIdx !== -1 ? rankIdx + 1 : null;

    res.json({
      player: {
        playerId: req.playerId,
        eventId: req.eventId,
        playerName: playerRes.data?.name ?? 'Operative',
        email: playerRes.data?.email ?? '',
      },
      event: eventRes.data,
      challenges,
      announcements: announcementsRes.data || [],
      scoreboard: {
        scores,
        userRank,
        frozen: !!eventRes.data.scoreboard_frozen_at,
        visible: scoreboardVisible,
      },
    });
  } catch (err: any) {
    console.error('[Dashboard Composite Error]', err);
    res.status(500).json({ error: 'Failed to load dashboard data' });
  }
});

/**
 * GET /api/challenges — list visible challenges for the player's event (P1-D: parallelized)
 */
router.get('/challenges', requirePlayerAuth, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const isSummary = req.query.summary === 'true';

    // Parallelize event status check, challenge query, and player solves query
    const [eventRes, challengesRes, solvesRes] = await Promise.all([
      supabase.from('events').select('status').eq('id', req.eventId!).maybeSingle(),
      supabase.from('challenges_public').select('*').eq('event_id', req.eventId!),
      supabase
        .from('submissions')
        .select('challenge_id, submitted_at')
        .eq('event_id', req.eventId!)
        .eq('player_id', req.playerId!)
        .eq('is_correct', true)
        .order('submitted_at', { ascending: false }),
    ]);

    if (!eventRes.data || eventRes.data.status === 'draft') {
      res.status(403).json({ error: 'Event is not currently active' });
      return;
    }

    if (challengesRes.error) {
      console.error('[Get Challenges DB Error]', challengesRes.error.message);
      res.status(500).json({ error: 'Failed to retrieve challenges' });
      return;
    }

    if (solvesRes.error) {
      console.warn('[Get Solves Warning]', solvesRes.error);
    }

    const solvedMap = new Map<string, string>();
    (solvesRes.data || []).forEach((s: any) => {
      if (!solvedMap.has(s.challenge_id)) {
        solvedMap.set(s.challenge_id, s.submitted_at);
      }
    });

    const result = (challengesRes.data || []).map((c: any) => {
      const item: any = {
        ...c,
        solved: solvedMap.has(c.id),
        solved_at: solvedMap.get(c.id) ?? null,
      };
      if (isSummary) {
        delete item.description;
      }
      return item;
    });

    res.json(result);
  } catch (err: any) {
    console.error('[Get Challenges Error]', err);
    res.status(500).json({ error: 'Failed to retrieve challenges' });
  }
});

/**
 * GET /api/challenges/:id/file/:file_id
 * Generate a short-lived signed URL for a challenge file attachment.
 * Checks player is enrolled + event active + challenge visible before issuing.
 */
router.get('/challenges/:id/file/:file_id', requirePlayerAuth, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { id: challenge_id, file_id } = req.params;

    // Verify event is not draft
    const { data: event } = await supabase
      .from('events')
      .select('status')
      .eq('id', req.eventId!)
      .maybeSingle();

    if (!event || event.status === 'draft') {
      res.status(403).json({ error: 'Event is not currently active' });
      return;
    }

    // Verify challenge is in the player's event and is visible
    const { data: challenge } = await supabase
      .from('challenges')
      .select('id, visible, event_id')
      .eq('id', challenge_id)
      .eq('event_id', req.eventId!)
      .eq('visible', true)
      .maybeSingle();

    if (!challenge) { res.status(404).json({ error: 'Challenge not found' }); return; }

    // Get the file record
    const { data: file } = await supabase
      .from('challenge_files')
      .select('*')
      .eq('id', file_id)
      .eq('challenge_id', challenge_id)
      .maybeSingle();

    if (!file) { res.status(404).json({ error: 'File not found' }); return; }

    if (file.file_type === 'url') {
      const extUrl = String(file.external_url || '').trim();
      if (!/^https?:\/\//i.test(extUrl)) {
        res.status(400).json({ error: 'Invalid external URL protocol' });
        return;
      }
      res.json({ url: extUrl, type: 'url', label: file.label });
      return;
    }

    if (!file.storage_path) { res.status(404).json({ error: 'File not available' }); return; }

    // Generate a 5-minute signed URL
    const { data: signed, error } = await supabase.storage
      .from('challenge-files')
      .createSignedUrl(file.storage_path, 300);  // 300 seconds = 5 minutes

    if (error || !signed) { res.status(500).json({ error: 'Failed to generate download URL' }); return; }

    res.json({ url: signed.signedUrl, type: file.file_type, label: file.label });
  } catch (err: any) {
    console.error('[File Download Error]', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * GET /api/scoreboard & /api/scoreboard/:event_id — public scoreboard (respects freeze + visibility)
 */
router.get(['/scoreboard', '/scoreboard/:event_id'], requirePlayerAuth, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const requestedEventId = req.params.event_id;
    if (requestedEventId && requestedEventId !== req.eventId) {
      res.status(403).json({ error: 'Not authorized to view this event scoreboard' });
      return;
    }
    const event_id = req.eventId!;

    const { data: event, error: eventError } = await supabase
      .from('events')
      .select('scoreboard_visible, scoreboard_frozen_at, status')
      .eq('id', event_id)
      .maybeSingle();

    if (eventError || !event || event.status === 'draft') {
      res.status(404).json({ error: 'Event not found or not currently active' });
      return;
    }
    if (!event.scoreboard_visible) {
      res.status(403).json({ error: 'Scoreboard is currently hidden' });
      return;
    }

    let query = supabase
      .from('scoreboard_cache')
      .select('player_id, total_points, challenges_solved, last_correct_at, updated_at, players(name)')
      .eq('event_id', event_id)
      .order('total_points', { ascending: false })
      .order('last_correct_at', { ascending: true });

    // If frozen, serve the snapshot as of freeze time
    if (event.scoreboard_frozen_at) {
      query = query.lte('updated_at', event.scoreboard_frozen_at);
    }

    const { data, error } = await query;
    if (error) {
      console.error('[Scoreboard DB Error]', error.message);
      res.status(500).json({ error: 'Failed to load scoreboard' });
      return;
    }
    res.json({ frozen: !!event.scoreboard_frozen_at, frozen_at: event.scoreboard_frozen_at, scores: data || [] });
  } catch (err: any) {
    console.error('[Scoreboard Error]', err);
    res.status(500).json({ error: 'Failed to load scoreboard' });
  }
});

/**
 * GET /api/announcements & /api/announcements/:event_id
 */
router.get(['/announcements', '/announcements/:event_id'], requirePlayerAuth, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const requestedEventId = req.params.event_id;
    if (requestedEventId && requestedEventId !== req.eventId) {
      res.status(403).json({ error: 'Not authorized to view announcements for this event' });
      return;
    }
    const event_id = req.eventId!;

    // Check event is not draft
    const { data: event } = await supabase
      .from('events')
      .select('status')
      .eq('id', event_id)
      .maybeSingle();

    if (!event || event.status === 'draft') {
      res.status(404).json({ error: 'Event not found' });
      return;
    }

    const { data, error } = await supabase
      .from('announcements')
      .select('id, message, created_at')
      .eq('event_id', event_id)
      .order('created_at', { ascending: false })
      .limit(50);

    if (error) {
      console.error('[Announcements DB Error]', error.message);
      res.status(500).json({ error: 'Failed to load announcements' });
      return;
    }
    res.json(data || []);
  } catch (err: any) {
    console.error('[Announcements Error]', err);
    res.status(500).json({ error: 'Failed to load announcements' });
  }
});

/**
 * GET /api/support/tickets — player's own tickets
 */
router.get('/support/tickets', requirePlayerAuth, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { data, error } = await supabase
      .from('support_tickets')
      .select('*, ticket_replies(*)')
      .eq('player_id', req.playerId!)
      .eq('event_id', req.eventId!)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('[Get Support Tickets DB Error]', error.message);
      res.status(500).json({ error: 'Failed to load support tickets' });
      return;
    }
    res.json(data || []);
  } catch (err: any) {
    console.error('[Get Support Tickets Error]', err);
    res.status(500).json({ error: 'Failed to load support tickets' });
  }
});

/**
 * POST /api/support/tickets — create a support ticket
 */
router.post('/support/tickets', requirePlayerAuth, ticketCreationLimiter, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const parsed = createTicketSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid subject and message are required' });
      return;
    }
    const { subject, message } = parsed.data;
    const { data, error } = await supabase
      .from('support_tickets')
      .insert({ event_id: req.eventId!, player_id: req.playerId!, subject, message })
      .select()
      .single();

    if (error) {
      console.error('[Create Support Ticket DB Error]', error.message);
      res.status(500).json({ error: 'Failed to create support ticket' });
      return;
    }
    res.status(201).json(data);
  } catch (err: any) {
    console.error('[Create Support Ticket Error]', err);
    res.status(500).json({ error: 'Failed to create support ticket' });
  }
});

/**
 * POST /api/support/tickets/:id/reply — player reply to own ticket
 */
router.post('/support/tickets/:id/reply', requirePlayerAuth, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    if (!z.string().uuid().safeParse(req.params.id).success) {
      res.status(400).json({ error: 'Invalid ticket ID' });
      return;
    }
    const parsed = ticketReplySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Message is required' });
      return;
    }
    const { message } = parsed.data;

    // Verify player owns this ticket within the current event
    const { data: ticket, error: tError } = await supabase
      .from('support_tickets')
      .select('player_id, event_id, status')
      .eq('id', req.params.id)
      .maybeSingle();

    if (tError || !ticket || ticket.player_id !== req.playerId || ticket.event_id !== req.eventId) {
      res.status(403).json({ error: 'Not authorized' });
      return;
    }
    if (ticket.status === 'closed') {
      res.status(400).json({ error: 'Cannot reply to a closed ticket' });
      return;
    }

    const { data, error } = await supabase.from('ticket_replies')
      .insert({ ticket_id: req.params.id, sender_type: 'player', message })
      .select()
      .single();

    if (error) {
      console.error('[Reply Support Ticket DB Error]', error.message);
      res.status(500).json({ error: 'Failed to send reply' });
      return;
    }
    res.status(201).json(data);
  } catch (err: any) {
    console.error('[Reply Support Ticket Error]', err);
    res.status(500).json({ error: 'Failed to send reply' });
  }
});

/**
 * POST /api/challenge-reactions — add/update a reaction on a challenge
 */
router.post('/challenge-reactions', requirePlayerAuth, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const parsed = reactionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid challenge_id and reaction (like|dislike) required' });
      return;
    }
    const { challenge_id, reaction } = parsed.data;

    // Verify challenge belongs to the player's event and is visible
    const { data: challenge } = await supabase
      .from('challenges')
      .select('id')
      .eq('id', challenge_id)
      .eq('event_id', req.eventId!)
      .eq('visible', true)
      .maybeSingle();

    if (!challenge) {
      res.status(404).json({ error: 'Challenge not found in current event' });
      return;
    }

    const { data, error } = await supabase.from('challenge_reactions').upsert({
      challenge_id, player_id: req.playerId!, reaction,
    }, { onConflict: 'challenge_id,player_id' }).select().single();

    if (error) {
      console.error('[Challenge Reaction DB Error]', error.message);
      res.status(500).json({ error: 'Failed to record reaction' });
      return;
    }
    res.json(data);
  } catch (err: any) {
    console.error('[Challenge Reaction Error]', err);
    res.status(500).json({ error: 'Failed to record reaction' });
  }
});

export default router;
