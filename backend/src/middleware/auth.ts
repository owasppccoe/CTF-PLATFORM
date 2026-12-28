import { Request, Response, NextFunction } from 'express';
import { supabase } from '../lib/supabase';
import { sha256 } from '../lib/crypto';

export interface AuthRequest extends Request {
  playerId?: string;
  eventId?: string;
  eventPlayerId?: string;
  sessionId?: string;
}

interface CachedSession {
  playerId: string;
  eventId: string;
  eventPlayerId: string;
  sessionId: string;
  expiresAt: number | null;
  cachedAt: number;
}

const SESSION_CACHE_TTL_MS = 60_000;
const SESSION_CACHE_MAX_SIZE = 5_000;
const sessionCache = new Map<string, CachedSession>();

function pruneSessionCache(now: number): void {
  if (sessionCache.size < SESSION_CACHE_MAX_SIZE) return;
  for (const [key, entry] of sessionCache.entries()) {
    if (now - entry.cachedAt >= SESSION_CACHE_TTL_MS || (entry.expiresAt && entry.expiresAt < now)) {
      sessionCache.delete(key);
    }
  }
  // If still at capacity, evict oldest entries (Map preserves insertion order)
  while (sessionCache.size >= SESSION_CACHE_MAX_SIZE) {
    const oldestKey = sessionCache.keys().next().value;
    if (!oldestKey) break;
    sessionCache.delete(oldestKey);
  }
}

/**
 * Invalidate in-memory session cache for a single token hash, or clear all entries.
 */
export function invalidateSessionCache(tokenHash?: string): void {
  if (tokenHash) {
    sessionCache.delete(tokenHash);
  } else {
    sessionCache.clear();
  }
}

/**
 * Invalidate only the cached session(s) belonging to a specific event_player_id.
 */
export function invalidateSessionCacheByEventPlayer(eventPlayerId: string): void {
  for (const [key, entry] of sessionCache.entries()) {
    if (entry.eventPlayerId === eventPlayerId) {
      sessionCache.delete(key);
    }
  }
}

/**
 * Player session validation middleware.
 * Validates the Bearer token, checks it's the active session,
 * checks session expiry (SEC-004), uses in-memory session cache (P0-A),
 * attaches player context to the request.
 */
export async function requirePlayerAuth(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing or invalid authorization header' });
    return;
  }

  const token = authHeader.slice(7);
  if (!token) {
    res.status(401).json({ error: 'Missing token' });
    return;
  }

  const tokenHash = sha256(token);
  const now = Date.now();

  // P0-A: Fast path — in-memory cache lookup
  const cached = sessionCache.get(tokenHash);
  if (cached && (now - cached.cachedAt < SESSION_CACHE_TTL_MS)) {
    if (cached.expiresAt && cached.expiresAt < now) {
      sessionCache.delete(tokenHash);
      res.status(401).json({ error: 'Session has expired' });
      return;
    }
    req.playerId = cached.playerId;
    req.eventId = cached.eventId;
    req.eventPlayerId = cached.eventPlayerId;
    req.sessionId = cached.sessionId;
    next();
    return;
  }

  // Fetch session + event_player in one query (including expires_at for SEC-004)
  const { data: session, error } = await supabase
    .from('sessions')
    .select(`
      id,
      revoked,
      expires_at,
      last_seen_at,
      event_player_id,
      event_players!sessions_event_player_id_fkey!inner (
        id,
        player_id,
        event_id,
        revoked,
        active_session_id,
        events!inner (
          status
        )
      )
    `)
    .eq('token_hash', tokenHash)
    .maybeSingle();

  if (error || !session) {
    sessionCache.delete(tokenHash);
    res.status(401).json({ error: 'Invalid or expired session' });
    return;
  }

  // Check session is not revoked
  if (session.revoked) {
    sessionCache.delete(tokenHash);
    res.status(401).json({ error: 'Session has been revoked' });
    return;
  }

  // SEC-004: Check session expiry
  if (session.expires_at) {
    const expTime = new Date(session.expires_at).getTime();
    if (expTime < now) {
      sessionCache.delete(tokenHash);
      res.status(401).json({ error: 'Session has expired' });
      return;
    }
  }

  const ep = session.event_players as any;
  if (!ep) {
    sessionCache.delete(tokenHash);
    res.status(401).json({ error: 'Associated event player not found' });
    return;
  }

  // Check this is still the active session
  if (ep.active_session_id !== session.id) {
    sessionCache.delete(tokenHash);
    res.status(401).json({ error: 'Session superseded by a newer login' });
    return;
  }

  // Check player is not revoked
  if (ep.revoked) {
    sessionCache.delete(tokenHash);
    res.status(403).json({ error: 'Your access to this event has been revoked' });
    return;
  }

  // Attach request context
  req.playerId = ep.player_id;
  req.eventId = ep.event_id;
  req.eventPlayerId = ep.id;
  req.sessionId = session.id;

  // Store in bounded cache
  pruneSessionCache(now);
  sessionCache.set(tokenHash, {
    playerId: ep.player_id,
    eventId: ep.event_id,
    eventPlayerId: ep.id,
    sessionId: session.id,
    expiresAt: session.expires_at ? new Date(session.expires_at).getTime() : null,
    cachedAt: now,
  });

  // Throttled last_seen_at update (only if >60s since last update)
  const lastSeen = session.last_seen_at ? new Date(session.last_seen_at).getTime() : 0;
  if (now - lastSeen > 60_000) {
    // Fire-and-forget, with safe error catch
    Promise.resolve(
      supabase
        .from('sessions')
        .update({ last_seen_at: new Date().toISOString() })
        .eq('id', session.id)
    ).catch((err: any) => {
      console.error('[Session LastSeen Update Error]', err);
    });
  }

  next();
}

/**
 * Middleware that additionally requires the event to be active.
 * Use on routes that should be blocked when event is closed.
 */
export async function requireActiveEvent(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  // Must run after requirePlayerAuth
  if (!req.eventId) {
    res.status(401).json({ error: 'Not authenticated' });
    return;
  }

  const { data: event } = await supabase
    .from('events')
    .select('status')
    .eq('id', req.eventId)
    .single();

  if (!event || event.status !== 'active') {
    res.status(403).json({ error: 'Event is not currently active' });
    return;
  }

  next();
}
