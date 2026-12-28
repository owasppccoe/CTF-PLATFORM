import { useState, useEffect, useCallback } from 'react';
import { Trophy, RefreshCw, Crown, Medal, Flame, Search, Download } from 'lucide-react';
import toast from 'react-hot-toast';
import { adminApi } from '../../lib/api';
import AdminSidebar from '../../components/admin/AdminSidebar';
import { safeFormatDistanceToNow } from '../../lib/dateUtils';
import { escapeCsvCell, sanitizeFilename } from '../../lib/csv';

interface ScoreEntry {
  player_id: string;
  total_points: number;
  challenges_solved: number;
  last_correct_at: string | null;
  players: { name: string; email: string } | null;
}

interface Event {
  id: string;
  name: string;
  status: string;
}

function AdminAvatar({ name, rank, size = 52 }: { name: string; rank?: number; size?: number }) {
  const initials = (name || 'AN')
    .trim()
    .split(/\s+/)
    .map(p => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const borderColor =
    rank === 1 ? '#ffd700' :
    rank === 2 ? '#c0ccd8' :
    rank === 3 ? '#f97316' :
    'rgba(255,255,255,0.1)';

  const glowColor =
    rank === 1 ? 'rgba(255,215,0,0.25)' :
    rank === 2 ? 'rgba(192,204,216,0.15)' :
    rank === 3 ? 'rgba(249,115,22,0.2)' : 'transparent';

  return (
    <div style={{
      width: `${size}px`,
      height: `${size}px`,
      borderRadius: '50%',
      background: '#0d0f1e',
      border: `2px solid ${borderColor}`,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      fontFamily: 'var(--font-heading)',
      fontWeight: 700,
      fontSize: `${size * 0.36}px`,
      color: borderColor,
      boxShadow: rank && rank <= 3 ? `0 0 14px ${glowColor}` : 'none',
      flexShrink: 0,
      letterSpacing: '0.04em',
    }}>
      {initials}
    </div>
  );
}

function RankBadge({ rank }: { rank: number }) {
  if (rank === 1) return <Crown size={15} color="#ffd700" />;
  if (rank === 2) return <Medal size={15} color="#c0ccd8" />;
  if (rank === 3) return <Medal size={15} color="#f97316" />;
  return null;
}

export default function AdminScoreboard() {
  const [events, setEvents] = useState<Event[]>([]);
  const [selectedEventId, setSelectedEventId] = useState<string>('');
  const [scores, setScores] = useState<ScoreEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [eventsLoading, setEventsLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [lastRefreshed, setLastRefreshed] = useState<Date | null>(null);

  useEffect(() => {
    const fetchEvents = async () => {
      try {
        const res = await adminApi.get('/api/admin/events');
        const data: Event[] = res.data || [];
        setEvents(data);
        const active = data.find(e => e.status === 'active' || e.status === 'paused');
        if (active) setSelectedEventId(active.id);
        else if (data.length > 0) setSelectedEventId(data[0].id);
      } catch {
        toast.error('Failed to load events');
      } finally { setEventsLoading(false); }
    };
    fetchEvents();
  }, []);

  const fetchScoreboard = useCallback(async () => {
    if (!selectedEventId) return;
    setLoading(true);
    try {
      const res = await adminApi.get(`/api/admin/scoreboard/${selectedEventId}`);
      setScores(res.data || []);
      setLastRefreshed(new Date());
    } catch {
      toast.error('Failed to load scoreboard');
    } finally { setLoading(false); }
  }, [selectedEventId]);

  useEffect(() => {
    fetchScoreboard();
  }, [fetchScoreboard]);

  const filtered = scores.filter(s => {
    const q = search.toLowerCase();
    return (
      (s.players?.name ?? '').toLowerCase().includes(q) ||
      (s.players?.email ?? '').toLowerCase().includes(q)
    );
  });

  const topThree = search === '' ? filtered.slice(0, 3) : [];
  const selectedEvent = events.find(e => e.id === selectedEventId);

  const exportCSV = () => {
    const rows = [
      ['Rank', 'Name', 'Email', 'Score', 'Solved', 'Last Correct At'],
      ...filtered.map((s, i) => [
        i + 1,
        s.players?.name ?? 'Anonymous',
        s.players?.email ?? '',
        s.total_points,
        s.challenges_solved,
        s.last_correct_at ? new Date(s.last_correct_at).toISOString() : '',
      ]),
    ];
    const csv = rows.map(r => r.map(escapeCsvCell).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `scoreboard-${sanitizeFilename(selectedEvent?.name ?? 'event')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="admin-layout">
      <AdminSidebar />
      <main className="admin-content">

        {/* Header */}
        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          flexWrap: 'wrap',
          gap: '16px',
          marginBottom: '24px',
          paddingBottom: '16px',
          borderBottom: '1px solid #1a1d2d',
        }}>
          <div>
            <h1 style={{ fontSize: '1.4rem', fontWeight: 600, color: '#ffffff', margin: 0 }}>
              Scoreboard
            </h1>
            <p style={{ fontSize: '0.85rem', color: '#8f96a3', marginTop: '4px' }}>
              Full live rankings — bypasses freeze &amp; visibility settings.
              {lastRefreshed && (
                <span style={{ marginLeft: '8px', color: '#6e7687' }}>
                  Updated {safeFormatDistanceToNow(lastRefreshed.toISOString(), { addSuffix: true })}
                </span>
              )}
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <select
              id="admin-scoreboard-event-select"
              value={selectedEventId}
              onChange={e => setSelectedEventId(e.target.value)}
              style={{
                background: '#11131f',
                border: '1px solid #1a1d2d',
                borderRadius: '6px',
                color: '#e2e8f0',
                fontSize: '0.83rem',
                padding: '6px 12px',
                fontFamily: 'var(--font-mono)',
                cursor: 'pointer',
              }}
            >
              {eventsLoading ? (
                <option>Loading events…</option>
              ) : events.length === 0 ? (
                <option>No events found</option>
              ) : (
                events.map(evt => (
                  <option key={evt.id} value={evt.id}>
                    {evt.name} ({evt.status})
                  </option>
                ))
              )}
            </select>

            <button
              id="admin-scoreboard-export-btn"
              className="btn btn--sm btn--outline"
              style={{ gap: '6px' }}
              onClick={exportCSV}
              disabled={filtered.length === 0}
            >
              <Download size={14} /> Export CSV
            </button>

            <button
              id="admin-scoreboard-refresh-btn"
              className="btn btn--sm btn--ghost"
              onClick={fetchScoreboard}
              disabled={loading}
              title="Refresh"
              style={{ padding: '6px 10px' }}
            >
              <RefreshCw size={14} className={loading ? 'spin' : ''} />
            </button>
          </div>
        </div>

        {/* Body */}
        {loading && scores.length === 0 ? (
          <div className="empty-state">
            <div className="terminal-loader">LOADING SCOREBOARD DATA...</div>
          </div>
        ) : !selectedEventId ? (
          <div className="empty-state">
            <Trophy size={40} color="#8f96a3" style={{ marginBottom: '12px' }} />
            <p>Select an event above to view its scoreboard.</p>
          </div>
        ) : scores.length === 0 ? (
          <div className="empty-state">
            <Flame size={40} color="#8f96a3" style={{ marginBottom: '12px', opacity: 0.5 }} />
            <p>No scores recorded for this event yet.</p>
          </div>
        ) : (
          <>
            {/* Stats bar */}
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
              gap: '12px',
              marginBottom: '24px',
            }}>
              {[
                { label: 'Total Players', value: scores.length },
                { label: 'Top Score', value: scores[0]?.total_points.toLocaleString() ?? '—' },
                { label: 'Top Solved', value: scores[0]?.challenges_solved ?? '—' },
                {
                  label: 'Avg. Score',
                  value: scores.length > 0
                    ? Math.round(scores.reduce((a, s) => a + s.total_points, 0) / scores.length).toLocaleString()
                    : '—',
                },
              ].map(stat => (
                <div key={stat.label} className="stat-card">
                  <div style={{ fontSize: '0.75rem', color: '#8f96a3', fontWeight: 500, marginBottom: '6px' }}>
                    {stat.label}
                  </div>
                  <div style={{ fontSize: '1.5rem', fontWeight: 600, color: '#ffffff', lineHeight: 1 }}>
                    {stat.value}
                  </div>
                </div>
              ))}
            </div>

            {/* Top 3 Podium */}
            {topThree.length > 0 && (
              <div style={{
                display: 'grid',
                gridTemplateColumns: topThree.length === 1
                  ? 'minmax(220px, 300px)'
                  : topThree.length === 2
                  ? 'repeat(2, minmax(190px, 270px))'
                  : 'repeat(3, minmax(170px, 240px))',
                gap: '14px',
                justifyContent: 'center',
                marginBottom: '28px',
              }}>
                {topThree.map((entry, idx) => {
                  const rank = idx + 1;
                  const accentColor = rank === 1 ? '#ffd700' : rank === 2 ? '#c0ccd8' : '#f97316';
                  const rankLabel = rank === 1 ? 'CHAMPION' : rank === 2 ? 'RUNNER UP' : '3RD PLACE';

                  return (
                    <div
                      key={entry.player_id}
                      style={{
                        background: '#11131f',
                        border: `1px solid ${accentColor}33`,
                        borderTop: `3px solid ${accentColor}`,
                        borderRadius: '10px',
                        padding: '18px 14px',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        textAlign: 'center',
                        gap: '7px',
                        boxShadow: `0 4px 18px ${accentColor}10`,
                      }}
                    >
                      <AdminAvatar name={entry.players?.name ?? 'AN'} rank={rank} size={50} />

                      <div style={{
                        fontFamily: 'var(--font-heading)',
                        fontWeight: 700,
                        color: '#ffffff',
                        fontSize: '0.9rem',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        maxWidth: '100%',
                      }}>
                        {entry.players?.name ?? 'Anonymous'}
                      </div>

                      <div style={{
                        fontSize: '0.7rem',
                        color: '#6e7687',
                        fontFamily: 'var(--font-mono)',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        maxWidth: '100%',
                      }}>
                        {entry.players?.email ?? '—'}
                      </div>

                      <div style={{
                        fontFamily: 'var(--font-mono)',
                        fontSize: '0.65rem',
                        color: accentColor,
                        letterSpacing: '0.1em',
                        fontWeight: 700,
                        textTransform: 'uppercase',
                      }}>
                        {rankLabel}
                      </div>

                      <div style={{ display: 'flex', gap: '18px', marginTop: '4px', width: '100%', justifyContent: 'center' }}>
                        <div style={{ textAlign: 'center' }}>
                          <div style={{ fontSize: '1.2rem', fontWeight: 700, color: '#fff', fontFamily: 'var(--font-heading)' }}>
                            {entry.total_points.toLocaleString()}
                          </div>
                          <div style={{ fontSize: '0.65rem', color: '#8f96a3', fontFamily: 'var(--font-mono)' }}>pts</div>
                        </div>
                        <div style={{ width: '1px', background: '#1a1d2d' }} />
                        <div style={{ textAlign: 'center' }}>
                          <div style={{ fontSize: '1.2rem', fontWeight: 700, color: '#fff', fontFamily: 'var(--font-heading)' }}>
                            {entry.challenges_solved}
                          </div>
                          <div style={{ fontSize: '0.65rem', color: '#8f96a3', fontFamily: 'var(--font-mono)' }}>solved</div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Search */}
            <div style={{ position: 'relative', marginBottom: '12px', maxWidth: '320px' }}>
              <Search size={14} style={{
                position: 'absolute',
                left: '11px',
                top: '50%',
                transform: 'translateY(-50%)',
                color: '#6e7687',
                pointerEvents: 'none',
              }} />
              <input
                id="admin-scoreboard-search"
                type="text"
                placeholder="Search by name or email…"
                value={search}
                onChange={e => setSearch(e.target.value)}
                style={{
                  width: '100%',
                  background: '#11131f',
                  border: '1px solid #1a1d2d',
                  borderRadius: '6px',
                  color: '#e2e8f0',
                  fontSize: '0.82rem',
                  padding: '7px 12px 7px 33px',
                  fontFamily: 'var(--font-mono)',
                  outline: 'none',
                  boxSizing: 'border-box',
                }}
              />
            </div>

            {/* Table */}
            <div className="table-wrapper">
              <table>
                <thead>
                  <tr>
                    <th style={{ textAlign: 'center', width: '70px' }}>Rank</th>
                    <th>Player</th>
                    <th>Email</th>
                    <th style={{ textAlign: 'center' }}>Solved</th>
                    <th style={{ textAlign: 'right' }}>Score</th>
                    <th style={{ textAlign: 'right' }}>Last Solve</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ textAlign: 'center', padding: '28px', color: '#6e7687' }}>
                        No players match your search.
                      </td>
                    </tr>
                  ) : (
                    filtered.map((entry, index) => {
                      const rank = index + 1;
                      const rankColor =
                        rank === 1 ? '#ffd700' :
                        rank === 2 ? '#c0ccd8' :
                        rank === 3 ? '#f97316' : '#6e7687';

                      return (
                        <tr
                          key={entry.player_id}
                          id={`admin-scoreboard-row-${rank}`}
                          style={{ background: rank <= 3 ? `${rankColor}08` : undefined }}
                        >
                          {/* Rank */}
                          <td style={{ textAlign: 'center' }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px' }}>
                              {rank <= 3 ? <RankBadge rank={rank} /> : null}
                              <span style={{
                                fontFamily: 'var(--font-mono)',
                                fontWeight: 700,
                                color: rankColor,
                                fontSize: '0.9rem',
                              }}>
                                #{rank}
                              </span>
                            </div>
                          </td>

                          {/* Name */}
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '9px' }}>
                              <AdminAvatar name={entry.players?.name ?? 'AN'} rank={rank} size={28} />
                              <span style={{
                                fontFamily: 'var(--font-heading)',
                                fontWeight: 600,
                                color: '#e2e8f0',
                                fontSize: '0.88rem',
                              }}>
                                {entry.players?.name ?? 'Anonymous'}
                              </span>
                            </div>
                          </td>

                          {/* Email */}
                          <td style={{ fontSize: '0.78rem', color: '#6e7687', fontFamily: 'var(--font-mono)' }}>
                            {entry.players?.email ?? '—'}
                          </td>

                          {/* Solved */}
                          <td style={{ textAlign: 'center' }}>
                            <span style={{
                              fontFamily: 'var(--font-mono)',
                              fontSize: '0.83rem',
                              fontWeight: 700,
                              color: '#e2e8f0',
                              background: 'rgba(255,255,255,0.04)',
                              border: '1px solid #1a1d2d',
                              borderRadius: '4px',
                              padding: '2px 10px',
                              display: 'inline-block',
                            }}>
                              {entry.challenges_solved ?? 0}
                            </span>
                          </td>

                          {/* Score */}
                          <td style={{
                            textAlign: 'right',
                            fontFamily: 'var(--font-heading)',
                            fontSize: '1rem',
                            fontWeight: 700,
                            color: '#ffffff',
                          }}>
                            {(entry.total_points ?? 0).toLocaleString()}
                          </td>

                          {/* Last solve */}
                          <td style={{ textAlign: 'right', fontSize: '0.76rem', color: '#6e7687', fontFamily: 'var(--font-mono)' }}>
                            {entry.last_correct_at
                              ? safeFormatDistanceToNow(entry.last_correct_at, { addSuffix: true })
                              : '—'}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {filtered.length > 0 && (
              <div style={{ marginTop: '10px', textAlign: 'right', fontSize: '0.74rem', color: '#6e7687', fontFamily: 'var(--font-mono)' }}>
                {filtered.length} player{filtered.length !== 1 ? 's' : ''} shown
                {search && ` · filtered from ${scores.length}`}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
