import { useState, useEffect, useCallback, useRef } from 'react';
import { Snowflake, EyeOff, Flame } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { api } from '../../lib/api';
import { useAuthStore } from '../../store/authStore';
import Navbar from '../../components/player/Navbar';
import { safeFormatDistanceToNow } from '../../lib/dateUtils';

interface ScoreEntry {
  player_id: string;
  total_points: number;
  challenges_solved: number;
  last_correct_at: string | null;
  players: { name: string } | null;
}

interface ScoreboardResponse {
  frozen: boolean;
  frozen_at: string | null;
  scores: ScoreEntry[];
}

function PodiumRibbon({ rank }: { rank: number }) {
  const isGold = rank === 1;
  const isSilver = rank === 2;
  const medalBorder = isGold ? '#ffd700' : isSilver ? '#e2e8f0' : '#f97316';
  const ribbonColor = isGold ? '#ef4444' : isSilver ? '#3b82f6' : '#10b981';
  const ribbonDark = isGold ? '#991b1b' : isSilver ? '#1d4ed8' : '#047857';

  return (
    <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '6px' }}>
      <svg width="44" height="48" viewBox="0 0 44 48" fill="none" xmlns="http://www.w3.org/2000/svg">
        {/* Ribbon tails */}
        <path d="M14 0L8 28L14 24L20 28L16 0H14Z" fill={ribbonColor} />
        <path d="M30 0L36 28L30 24L24 28L28 0H30Z" fill={ribbonDark} />
        {/* Medal circle */}
        <circle cx="22" cy="25" r="14" fill="#0c0e17" stroke={medalBorder} strokeWidth="2.2" />
        <circle cx="22" cy="25" r="11" fill="none" stroke={medalBorder} strokeWidth="1" strokeDasharray="2 2" opacity="0.45" />
        {/* Rank number */}
        <text
          x="22"
          y="30"
          textAnchor="middle"
          fill={medalBorder}
          fontSize="13"
          fontWeight="800"
          fontFamily="var(--font-mono)"
        >
          {rank}
        </text>
      </svg>
    </div>
  );
}

function UserAvatar({ name, size = 60, rank }: { name: string; size?: number; rank?: number }) {
  const initials = (name || 'Anonymous')
    .trim()
    .split(/\s+/)
    .map(p => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase() || 'OP';

  const borderColor =
    rank === 1 ? '#ffd700' : rank === 2 ? '#e2e8f0' : rank === 3 ? '#f97316' : 'rgba(255, 255, 255, 0.12)';
  const textColor =
    rank === 1 ? '#ffd700' : rank === 2 ? '#e2e8f0' : rank === 3 ? '#f97316' : 'var(--color-text-secondary)';

  return (
    <div
      style={{
        width: `${size}px`,
        height: `${size}px`,
        borderRadius: '50%',
        backgroundColor: '#0c0e17',
        border: `2px solid ${borderColor}`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontFamily: 'var(--font-heading)',
        fontWeight: 700,
        fontSize: `${size * 0.38}px`,
        color: textColor,
        boxShadow: rank === 1 ? '0 0 16px rgba(255, 215, 0, 0.2)' : 'none',
        flexShrink: 0,
        letterSpacing: '0.04em',
      }}
    >
      {initials}
    </div>
  );
}

export default function ScoreboardPage() {
  const { eventId, playerId } = useAuthStore();
  const [scoreboard, setScoreboard] = useState<ScoreboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [hidden, setHidden] = useState(false);

  const lastFetchTimeRef = useRef(0);
  const throttleTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fetchScoreboard = useCallback(async () => {
    if (!eventId) return;
    try {
      const res = await api.get(`/api/scoreboard/${eventId}`);
      setScoreboard(res.data);
      setHidden(false);
    } catch (err: any) {
      if (err.response?.status === 403) setHidden(true);
    } finally {
      setLoading(false);
    }
  }, [eventId]);

  const throttledFetchScoreboard = useCallback(() => {
    const now = Date.now();
    const timeSinceLastFetch = now - lastFetchTimeRef.current;
    const THROTTLE_MS = 10_000;

    if (timeSinceLastFetch >= THROTTLE_MS) {
      lastFetchTimeRef.current = now;
      fetchScoreboard();
    } else if (!throttleTimeoutRef.current) {
      const remaining = THROTTLE_MS - timeSinceLastFetch;
      throttleTimeoutRef.current = setTimeout(() => {
        throttleTimeoutRef.current = null;
        lastFetchTimeRef.current = Date.now();
        fetchScoreboard();
      }, remaining);
    }
  }, [fetchScoreboard]);

  useEffect(() => {
    lastFetchTimeRef.current = Date.now();
    fetchScoreboard();

    // Supabase Realtime subscription on scoreboard_cache with 10s throttle
    const channel = supabase
      .channel(`scoreboard:${eventId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'scoreboard_cache', filter: `event_id=eq.${eventId}` },
        () => { throttledFetchScoreboard(); }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
      if (throttleTimeoutRef.current) {
        clearTimeout(throttleTimeoutRef.current);
      }
    };
  }, [eventId, fetchScoreboard, throttledFetchScoreboard]);

  const scores = scoreboard?.scores || [];
  const topThree = scores.slice(0, 3);

  return (
    <div style={{ minHeight: '100vh', position: 'relative' }}>
      <Navbar />

      <div className="container" style={{ paddingTop: 'var(--space-8)', paddingBottom: 'var(--space-12)' }}>
        {/* Section Header */}
        <div className="section-header">
          <div>
            <h1 style={{ color: '#fff', margin: 0 }}>
              Live <span style={{ color: 'var(--color-neon)' }}>Scoreboard</span>
            </h1>
            {scoreboard?.frozen && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '10px' }}>
                <span className="badge badge--cyan" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                  <Snowflake size={13} color="var(--color-cyan)" />
                  Scoreboard Frozen {scoreboard.frozen_at
                    ? `· ${safeFormatDistanceToNow(scoreboard.frozen_at)}`
                    : ''}
                </span>
              </div>
            )}
          </div>
        </div>

        {loading ? (
          <div className="empty-state">
            <div className="terminal-loader">INITIALIZING SCOREBOARD STREAM...</div>
          </div>
        ) : hidden ? (
          <div className="card card--glow" style={{ textAlign: 'center', padding: 'var(--space-16)' }}>
            <EyeOff size={52} color="var(--color-text-muted)" style={{ marginBottom: '16px' }} />
            <h3 style={{ color: '#fff', fontSize: '1.4rem' }}>Scoreboard Masked</h3>
            <p style={{ marginTop: '8px' }}>The organizer has temporarily hidden the scoreboard for competition confidentiality.</p>
          </div>
        ) : scores.length === 0 ? (
          <div className="empty-state">
            <Flame size={48} color="var(--color-neon)" style={{ opacity: 0.5, animation: 'floatSlow 4s ease-in-out infinite' }} />
            <p style={{ marginTop: '16px' }}>No scores submitted yet. Capture the first flag to claim the lead!</p>
          </div>
        ) : (
          <>
            {/* Top 3 Podium Highlights */}
            {topThree.length > 0 && (
              <div
                className="podium-grid"
                style={topThree.length < 3 ? {
                  gridTemplateColumns: topThree.length === 1 ? 'minmax(280px, 380px)' : 'repeat(2, minmax(260px, 360px))',
                  justifyContent: 'center',
                } : {}}
              >
                {topThree.map((entry, idx) => {
                  const rank = idx + 1;
                  const isMe = entry.player_id === playerId;
                  const iconColor = rank === 1 ? '#ffd700' : rank === 2 ? '#e2e8f0' : '#f97316';
                  const title = rank === 1 ? 'CHAMPION' : rank === 2 ? 'RUNNER UP' : '3RD PLACE';

                  return (
                    <div
                      key={entry.player_id}
                      className={`podium-card podium-card--rank-${rank}`}
                    >
                      {/* Top Ribbon Medal */}
                      <PodiumRibbon rank={rank} />

                      {/* Circular Avatar */}
                      <div style={{ display: 'flex', justifyContent: 'center', marginTop: '4px', marginBottom: '12px' }}>
                        <UserAvatar
                          name={entry.players?.name ?? 'Anonymous'}
                          size={rank === 1 ? 74 : 60}
                          rank={rank}
                        />
                      </div>

                      {/* Username */}
                      <div style={{
                        fontFamily: 'var(--font-heading)',
                        fontSize: rank === 1 ? '1.3rem' : '1.15rem',
                        fontWeight: 700,
                        color: isMe ? 'var(--color-cyan)' : '#fff',
                        marginBottom: '4px',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        maxWidth: '90%',
                      }}>
                        {entry.players?.name ?? 'Anonymous'}
                        {isMe && <span style={{ fontSize: '0.7rem', color: 'var(--color-cyan)', marginLeft: '6px' }}>(you)</span>}
                      </div>

                      {/* Rank Title */}
                      <div style={{
                        fontFamily: 'var(--font-mono)',
                        fontSize: '0.72rem',
                        color: iconColor,
                        letterSpacing: '0.1em',
                        fontWeight: 700,
                        marginBottom: '10px',
                        textTransform: 'uppercase',
                      }}>
                        {title}
                      </div>

                      {/* Score */}
                      <div style={{
                        fontFamily: 'var(--font-heading)',
                        fontSize: rank === 1 ? '1.45rem' : '1.25rem',
                        fontWeight: 700,
                        color: '#fff',
                        marginBottom: '4px',
                      }}>
                        <span style={{ fontSize: '0.74rem', color: 'var(--color-text-muted)', fontFamily: 'var(--font-mono)', fontWeight: 500 }}>Score: </span>
                        {(entry.total_points ?? 0).toLocaleString()}
                      </div>

                      {/* Task Completed */}
                      <div style={{
                        fontSize: '0.74rem',
                        color: 'var(--color-text-muted)',
                        fontFamily: 'var(--font-mono)',
                      }}>
                        Task Completed: <span style={{ color: '#fff', fontWeight: 600 }}>{entry.challenges_solved ?? 0}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Scoreboard Table */}
            <div className="table-wrapper">
              <div style={{
                display: 'grid',
                gridTemplateColumns: '80px 1fr 140px 160px',
                gap: 'var(--space-4)',
                padding: '14px 24px',
                borderBottom: '1px solid var(--color-border)',
                fontSize: '0.72rem',
                textTransform: 'uppercase',
                letterSpacing: '0.09em',
                color: 'var(--color-text-muted)',
                fontFamily: 'var(--font-mono)',
                background: 'rgba(8, 8, 16, 0.9)',
                fontWeight: 700,
              }}>
                <span style={{ textAlign: 'center' }}>RANK</span>
                <span>NAME</span>
                <span style={{ textAlign: 'center' }}>SOLVED</span>
                <span style={{ textAlign: 'right' }}>TOTAL SCORE</span>
              </div>

              {scores.map((entry, index) => {
                const rank = index + 1;
                const isMe = entry.player_id === playerId;
                const rankColor = rank === 1 ? '#ffd700' : rank === 2 ? '#e2e8f0' : rank === 3 ? '#f97316' : 'var(--color-text-muted)';

                return (
                  <div
                    key={entry.player_id}
                    id={`scoreboard-row-${rank}`}
                    className={`scoreboard-row ${rank <= 3 ? 'scoreboard-row--top' : ''}`}
                    style={isMe ? {
                      backgroundColor: 'rgba(0, 229, 255, 0.05)',
                      borderLeft: '3px solid var(--color-cyan)',
                    } : {}}
                  >
                    {/* 1. RANK */}
                    <div style={{ fontFamily: 'var(--font-mono)', fontSize: '1.05rem', fontWeight: 700, textAlign: 'center', color: rankColor }}>
                      #{rank}
                    </div>

                    {/* 2. NAME */}
                    <div style={{
                      fontFamily: 'var(--font-heading)',
                      fontWeight: 600,
                      fontSize: '0.98rem',
                      color: isMe ? 'var(--color-cyan)' : '#fff',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}>
                      <span>{entry.players?.name ?? 'Anonymous Operative'}</span>
                      {isMe && <span className="badge badge--cyan" style={{ fontSize: '0.62rem', padding: '1px 8px', flexShrink: 0 }}>YOU</span>}
                    </div>

                    {/* 3. SOLVED */}
                    <div style={{ textAlign: 'center' }}>
                      <span className="badge badge--ghost" style={{
                        fontFamily: 'var(--font-mono)',
                        fontSize: '0.82rem',
                        fontWeight: 700,
                        padding: '3px 12px',
                        border: '1px solid var(--color-border)',
                        color: 'var(--color-text-primary)',
                        backgroundColor: 'rgba(255, 255, 255, 0.03)',
                      }}>
                        {entry.challenges_solved ?? 0}
                      </span>
                    </div>

                    {/* 4. TOTAL SCORE */}
                    <div style={{ textAlign: 'right', fontFamily: 'var(--font-heading)', fontSize: '1.15rem', fontWeight: 700, color: '#fff' }}>
                      {(entry.total_points ?? 0).toLocaleString()}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
