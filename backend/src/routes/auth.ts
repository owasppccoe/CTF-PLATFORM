import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { supabase } from '../lib/supabase';
import { sha256, generateToken, timingSafeEqual } from '../lib/crypto';
import { loginIpLimiter, loginEmailLimiter } from '../middleware/rateLimiter';
import {
  requirePlayerAuth,
  AuthRequest,
  invalidateSessionCache,
  invalidateSessionCacheByEventPlayer,
} from '../middleware/auth';

const router = Router();

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.string().email()),
  code: z.string().trim().min(1),
  event_id: z.string().trim().uuid(),
});

// Session TTL in milliseconds (default: 7 days). Configurable via SESSION_TTL_DAYS env var.
const SESSION_TTL_MS = (Number(process.env.SESSION_TTL_DAYS) || 7) * 24 * 60 * 60 * 1000;
const GENERIC_AUTH_ERROR = 'Invalid email or code';

async function logLoginAttempt(eventId: string, email: string, ip: string, success: boolean): Promise<void> {
  try {
    await supabase.from('login_attempts').insert({ event_id: eventId, email, ip, success });
  } catch (logErr) {
    console.error('[Login Attempt Log Error]', logErr);
  }
}

async function handlePlayerLogin(req: Request, res: Response, force: boolean): Promise<void> {
  try {
    const parseResult = loginSchema.safeParse(req.body);
    if (!parseResult.success) {
      res.status(400).json({ error: 'Invalid request body' });
      return;
    }

    const { email, code, event_id } = parseResult.data;
    const ip = req.ip ?? req.socket.remoteAddress ?? 'unknown';
    const userAgent = req.headers['user-agent'] ?? '';

    // 1. Block logins for nonexistent or draft events
    const { data: event, error: eventError } = await supabase
      .from('events')
      .select('id, status')
      .eq('id', event_id)
      .maybeSingle();

    if (eventError || !event || event.status === 'draft') {
      await logLoginAttempt(event_id, email, ip, false);
      res.status(401).json({ error: GENERIC_AUTH_ERROR });
      return;
    }

    // 2. Look up player
    const { data: player, error: playerError } = await supabase
      .from('players')
      .select('id, global_banned')
      .eq('email', email.toLowerCase())
      .maybeSingle();

    if (playerError || !player || player.global_banned) {
      await logLoginAttempt(event_id, email, ip, false);
      res.status(401).json({ error: GENERIC_AUTH_ERROR });
      return;
    }

    const { data: eventPlayer, error: epError } = await supabase
      .from('event_players')
      .select('id, code_hash, revoked, active_session_id, used_at')
      .eq('event_id', event_id)
      .eq('player_id', player.id)
      .maybeSingle();

    if (epError || !eventPlayer || eventPlayer.revoked) {
      await logLoginAttempt(event_id, email, ip, false);
      res.status(401).json({ error: GENERIC_AUTH_ERROR });
      return;
    }

    // 3. Constant-time compare sha256(code) vs stored code_hash (supports legacy code:hash format)
    const codeHash = sha256(code);
    let storedHash = eventPlayer.code_hash || '';
    if (storedHash.includes(':')) {
      storedHash = storedHash.split(':')[1];
    }
    if (!timingSafeEqual(codeHash, storedHash)) {
      await logLoginAttempt(event_id, email, ip, false);
      res.status(401).json({ error: GENERIC_AUTH_ERROR });
      return;
    }

    // 4. Single-session check (or revoke on force-login)
    if (eventPlayer.active_session_id) {
      if (force) {
        await supabase
          .from('sessions')
          .update({ revoked: true, revoked_reason: 'force_login' })
          .eq('id', eventPlayer.active_session_id);
        invalidateSessionCacheByEventPlayer(eventPlayer.id);
      } else {
        const { data: existingSession } = await supabase
          .from('sessions')
          .select('id, revoked')
          .eq('id', eventPlayer.active_session_id)
          .maybeSingle();

        if (existingSession && !existingSession.revoked) {
          await logLoginAttempt(event_id, email, ip, false);
          res.status(409).json({
            error: 'session_conflict',
            message: 'You are already logged in on another device. Use force login to continue here.',
          });
          return;
        }
      }
    }

    // 5. Issue new session with expires_at
    const token = generateToken();
    const tokenHash = sha256(token);
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();

    const { data: newSession, error: sessionError } = await supabase
      .from('sessions')
      .insert({
        event_player_id: eventPlayer.id,
        token_hash: tokenHash,
        expires_at: expiresAt,
        ip,
        user_agent: userAgent,
      })
      .select('id')
      .single();

    if (sessionError || !newSession) {
      await logLoginAttempt(event_id, email, ip, false);
      res.status(500).json({ error: 'Failed to create session' });
      return;
    }

    // 6. Update event_player
    const epUpdate: Record<string, unknown> = {
      active_session_id: newSession.id,
      last_login_at: now,
    };
    if (!eventPlayer.used_at) {
      epUpdate.used_at = now;
    }
    await supabase.from('event_players').update(epUpdate).eq('id', eventPlayer.id);

    await logLoginAttempt(event_id, email, ip, true);

    res.status(200).json({
      token,
      player_id: player.id,
      event_id,
      ...(force ? { forced: true } : {}),
    });
  } catch (err: any) {
    console.error(force ? '[Player Force Login Error]' : '[Player Login Error]', err);
    res.status(500).json({ error: 'Authentication service error' });
  }
}

/**
 * GET /api/auth/events
 * Returns active public events so players can easily join the competition.
 */
router.get('/events', async (_req: Request, res: Response): Promise<void> => {
  try {
    const { data: events, error } = await supabase
      .from('events')
      .select('id, name, description, status, start_time, end_time')
      .eq('status', 'active')
      .order('created_at', { ascending: false });

    if (error) {
      res.status(500).json({ error: 'Failed to fetch events' });
      return;
    }
    res.json({ events: events || [] });
  } catch (err: any) {
    console.error('[Get Events Error]', err);
    res.status(500).json({ error: 'Failed to fetch events' });
  }
});

/**
 * POST /api/auth/login
 */
router.post('/login', loginIpLimiter, loginEmailLimiter, async (req: Request, res: Response): Promise<void> => {
  await handlePlayerLogin(req, res, false);
});

/**
 * POST /api/auth/login/force
 */
router.post('/login/force', loginIpLimiter, loginEmailLimiter, async (req: Request, res: Response): Promise<void> => {
  await handlePlayerLogin(req, res, true);
});

/**
 * POST /api/auth/logout
 * Revokes the current session.
 */
router.post('/logout', requirePlayerAuth, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    if (!req.sessionId || !req.eventPlayerId) {
      res.status(401).json({ error: 'Not authenticated' });
      return;
    }

    await supabase
      .from('sessions')
      .update({ revoked: true, revoked_reason: 'logout' })
      .eq('id', req.sessionId);

    const authHeader = req.headers.authorization;
    if (authHeader?.startsWith('Bearer ')) {
      invalidateSessionCache(sha256(authHeader.slice(7)));
    } else {
      invalidateSessionCacheByEventPlayer(req.eventPlayerId);
    }

    await supabase
      .from('event_players')
      .update({ active_session_id: null })
      .eq('id', req.eventPlayerId);

    res.status(200).json({ message: 'Logged out successfully' });
  } catch (err: any) {
    console.error('[Player Logout Error]', err);
    res.status(500).json({ error: 'Failed to log out' });
  }
});

export default router;
