import { describe, it, expect, vi, beforeEach } from 'vitest';
import { sha256 } from '../lib/crypto';

const mockFrom = vi.fn();

vi.mock('../lib/supabase', () => ({
  supabase: {
    from: (...args: unknown[]) => mockFrom(...args),
  },
}));

import {
  requirePlayerAuth,
  invalidateSessionCache,
  invalidateSessionCacheByEventPlayer,
  AuthRequest,
} from './auth';

function createMockRes() {
  const res: any = {
    statusCode: 200,
    body: null,
    status: vi.fn((code: number) => {
      res.statusCode = code;
      return res;
    }),
    json: vi.fn((payload: unknown) => {
      res.body = payload;
      return res;
    }),
  };
  return res;
}

function mockSessionLookup(session: any, error: any = null) {
  return {
    select: vi.fn().mockReturnValue({
      eq: vi.fn().mockReturnValue({
        maybeSingle: vi.fn().mockResolvedValue({ data: session, error }),
      }),
    }),
  };
}

describe('requirePlayerAuth middleware (mocked Supabase)', () => {
  beforeEach(() => {
    mockFrom.mockReset();
    invalidateSessionCache();
  });

  it('rejects requests without a Bearer token with 401', async () => {
    const req = { headers: {} } as AuthRequest;
    const res = createMockRes();
    const next = vi.fn();

    await requirePlayerAuth(req, res, next);

    expect(res.statusCode).toBe(401);
    expect(next).not.toHaveBeenCalled();
  });

  it('caches a valid session and supports targeted invalidation by event_player_id', async () => {
    const tokenA = 'token-player-a';
    const tokenB = 'token-player-b';
    const futureExpiry = new Date(Date.now() + 60_000).toISOString();

    mockFrom
      .mockReturnValueOnce(
        mockSessionLookup({
          id: 'sess-a',
          revoked: false,
          expires_at: futureExpiry,
          last_seen_at: new Date().toISOString(),
          event_players: {
            id: 'ep-a',
            player_id: 'player-a',
            event_id: 'event-1',
            revoked: false,
            active_session_id: 'sess-a',
          },
        })
      )
      .mockReturnValueOnce(
        mockSessionLookup({
          id: 'sess-b',
          revoked: false,
          expires_at: futureExpiry,
          last_seen_at: new Date().toISOString(),
          event_players: {
            id: 'ep-b',
            player_id: 'player-b',
            event_id: 'event-1',
            revoked: false,
            active_session_id: 'sess-b',
          },
        })
      );

    const nextA = vi.fn();
    await requirePlayerAuth({ headers: { authorization: `Bearer ${tokenA}` } } as AuthRequest, createMockRes(), nextA);
    const nextB = vi.fn();
    await requirePlayerAuth({ headers: { authorization: `Bearer ${tokenB}` } } as AuthRequest, createMockRes(), nextB);
    expect(nextA).toHaveBeenCalledTimes(1);
    expect(nextB).toHaveBeenCalledTimes(1);
    expect(mockFrom).toHaveBeenCalledTimes(2);

    // Cached lookup should not hit Supabase again
    await requirePlayerAuth({ headers: { authorization: `Bearer ${tokenA}` } } as AuthRequest, createMockRes(), nextA);
    expect(mockFrom).toHaveBeenCalledTimes(2);

    // Evict ONLY player A
    invalidateSessionCacheByEventPlayer('ep-a');

    // Player B stays cached (still 2 DB calls)
    await requirePlayerAuth({ headers: { authorization: `Bearer ${tokenB}` } } as AuthRequest, createMockRes(), nextB);
    expect(mockFrom).toHaveBeenCalledTimes(2);

    // Player A must hit DB again (now returns revoked)
    mockFrom.mockReturnValueOnce(
      mockSessionLookup({
        id: 'sess-a',
        revoked: true,
        expires_at: futureExpiry,
        event_players: { id: 'ep-a', player_id: 'player-a', event_id: 'event-1', revoked: false, active_session_id: 'sess-a' },
      })
    );
    const resA = createMockRes();
    const nextA2 = vi.fn();
    await requirePlayerAuth({ headers: { authorization: `Bearer ${tokenA}` } } as AuthRequest, resA, nextA2);
    expect(mockFrom).toHaveBeenCalledTimes(3);
    expect(resA.statusCode).toBe(401);
    expect(nextA2).not.toHaveBeenCalled();

    // Ensure token hash helper matches expected format
    expect(sha256(tokenA)).toHaveLength(64);
  });

  it('rejects superseded sessions with 401 and revoked players with 403', async () => {
    const futureExpiry = new Date(Date.now() + 60_000).toISOString();

    mockFrom.mockReturnValueOnce(
      mockSessionLookup({
        id: 'old-sess',
        revoked: false,
        expires_at: futureExpiry,
        event_players: {
          id: 'ep-1',
          player_id: 'pl-1',
          event_id: 'ev-1',
          revoked: false,
          active_session_id: 'new-sess',
        },
      })
    );
    const resSuperseded = createMockRes();
    await requirePlayerAuth(
      { headers: { authorization: 'Bearer superseded-token' } } as AuthRequest,
      resSuperseded,
      vi.fn()
    );
    expect(resSuperseded.statusCode).toBe(401);

    mockFrom.mockReturnValueOnce(
      mockSessionLookup({
        id: 'rev-sess',
        revoked: false,
        expires_at: futureExpiry,
        event_players: {
          id: 'ep-2',
          player_id: 'pl-2',
          event_id: 'ev-1',
          revoked: true,
          active_session_id: 'rev-sess',
        },
      })
    );
    const resRevoked = createMockRes();
    await requirePlayerAuth(
      { headers: { authorization: 'Bearer revoked-player-token' } } as AuthRequest,
      resRevoked,
      vi.fn()
    );
    expect(resRevoked.statusCode).toBe(403);
  });
});
