import { useState, useEffect } from 'react';
import {
  Clock, Megaphone, PieChart
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { api } from '../../lib/api';
import { useAuthStore } from '../../store/authStore';
import Navbar from '../../components/player/Navbar';
import { safeFormatDistanceToNow } from '../../lib/dateUtils';
import LinkifiedText from '../../components/common/LinkifiedText';

interface Challenge {
  id: string;
  title: string;
  points: number;
  difficulty: 'easy' | 'medium' | 'hard';
  category_name: string;
  solved?: boolean;
  solved_at?: string | null;
}

interface CategoryStat {
  name: string;
  total: number;
  solved: number;
  totalPoints: number;
  earnedPoints: number;
  color: string;
}

const CATEGORY_COLORS = [
  '#00e5ff', // Cyan
  '#00ff66', // Neon Green
  '#a855f7', // Purple
  '#f59e0b', // Amber
  '#ec4899', // Pink
  '#3b82f6', // Blue
  '#14b8a6', // Teal
];

function CategoryPieChart({
  stats,
  totalChallenges,
  solvePercentage,
}: {
  stats: CategoryStat[];
  totalChallenges: number;
  solvePercentage: number;
}) {
  const [activeIdx, setActiveIdx] = useState<number | null>(null);

  if (stats.length === 0 || totalChallenges === 0) {
    return (
      <div className="empty-state" style={{ padding: 'var(--space-8)' }}>
        <p>No category data available.</p>
      </div>
    );
  }

  const cx = 100;
  const cy = 100;
  const rOuter = 76;
  const rInner = 48;

  let cumulativeAngle = -Math.PI / 2;

  const slices = stats.map((cat) => {
    const fraction = cat.total / totalChallenges;
    const angle = fraction * 2 * Math.PI;
    const startAngle = cumulativeAngle;
    const endAngle = cumulativeAngle + angle;
    cumulativeAngle = endAngle;

    const x1 = cx + rOuter * Math.cos(startAngle);
    const y1 = cy + rOuter * Math.sin(startAngle);
    const x2 = cx + rOuter * Math.cos(endAngle);
    const y2 = cy + rOuter * Math.sin(endAngle);

    const x3 = cx + rInner * Math.cos(endAngle);
    const y3 = cy + rInner * Math.sin(endAngle);
    const x4 = cx + rInner * Math.cos(startAngle);
    const y4 = cy + rInner * Math.sin(startAngle);

    const largeArc = angle > Math.PI ? 1 : 0;

    const pathData =
      stats.length === 1
        ? `M ${cx} ${cy - rOuter} A ${rOuter} ${rOuter} 0 1 1 ${cx - 0.01} ${cy - rOuter} L ${cx - 0.01} ${cy - rInner} A ${rInner} ${rInner} 0 1 0 ${cx} ${cy - rInner} Z`
        : `M ${x1} ${y1} A ${rOuter} ${rOuter} 0 ${largeArc} 1 ${x2} ${y2} L ${x3} ${y3} A ${rInner} ${rInner} 0 ${largeArc} 0 ${x4} ${y4} Z`;

    return {
      cat,
      pathData,
      color: cat.color,
      fraction,
    };
  });

  const activeStat = activeIdx !== null ? stats[activeIdx] : null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '20px', flexWrap: 'wrap' }}>
        {/* SVG Donut */}
        <div style={{ position: 'relative', width: '180px', height: '180px', flexShrink: 0 }}>
          <svg viewBox="0 0 200 200" width="180" height="180" style={{ overflow: 'visible' }}>
            {slices.map((slice, idx) => {
              const isHovered = activeIdx === idx;
              return (
                <path
                  key={slice.cat.name || `slice-${idx}`}
                  d={slice.pathData}
                  fill={slice.color}
                  opacity={activeIdx === null ? 0.78 : isHovered ? 1 : 0.35}
                  style={{
                    cursor: 'pointer',
                    transition: 'opacity 0.2s ease',
                  }}
                  onMouseEnter={() => setActiveIdx(idx)}
                  onMouseLeave={() => setActiveIdx(null)}
                />
              );
            })}
          </svg>

          {/* Donut Center Display */}
          <div
            style={{
              position: 'absolute',
              top: '50%',
              left: '50%',
              transform: 'translate(-50%, -50%)',
              textAlign: 'center',
              pointerEvents: 'none',
            }}
          >
            <div style={{ fontFamily: 'var(--font-heading)', fontSize: '1.4rem', fontWeight: 800, color: '#fff', lineHeight: 1.1 }}>
              {activeStat ? `${Math.round((activeStat.solved / (activeStat.total || 1)) * 100)}%` : `${solvePercentage}%`}
            </div>
            <div style={{ fontSize: '0.62rem', fontFamily: 'var(--font-mono)', color: 'var(--color-text-muted)', letterSpacing: '0.08em', marginTop: '2px' }}>
              {activeStat ? 'CLEARED' : 'OVERALL'}
            </div>
          </div>
        </div>

        {/* Legend List */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', minWidth: '170px', flex: 1 }}>
          {stats.map((cat, idx) => {
            const isHovered = activeIdx === idx;
            const pct = Math.round((cat.solved / (cat.total || 1)) * 100);
            return (
              <div
                key={cat.name || `cat-${idx}`}
                onMouseEnter={() => setActiveIdx(idx)}
                onMouseLeave={() => setActiveIdx(null)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '5px 8px',
                  borderRadius: 'var(--radius-sm)',
                  backgroundColor: isHovered ? 'rgba(255, 255, 255, 0.04)' : 'transparent',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  {/* Dim, matte bullet point without glow */}
                  <span
                    style={{
                      width: '7px',
                      height: '7px',
                      borderRadius: '50%',
                      backgroundColor: cat.color,
                      opacity: 0.65,
                      flexShrink: 0,
                    }}
                  />
                  <span style={{ fontSize: '0.78rem', color: isHovered ? '#fff' : 'var(--color-text-secondary)', fontFamily: 'var(--font-mono)' }}>
                    {cat.name || 'General'}
                  </span>
                </div>
                <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', fontFamily: 'var(--font-mono)' }}>
                  {cat.solved}/{cat.total} <span style={{ color: cat.solved === cat.total && cat.total > 0 ? '#fff' : 'var(--color-text-secondary)', fontWeight: 600 }}>({pct}%)</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}



export default function DashboardPage() {
  const { eventId, playerId, playerName } = useAuthStore();
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [solvedIds, setSolvedIds] = useState<Set<string>>(new Set());
  const [announcements, setAnnouncements] = useState<any[]>([]);
  const [userRank, setUserRank] = useState<number | null>(null);
  const [scoreboardVisible, setScoreboardVisible] = useState<boolean>(true);

  useEffect(() => {
    let channel: any = null;

    const fetchDashboardData = async () => {
      try {
        const res = await api.get('/api/dashboard');
        const data = res.data;

        if (data.player?.playerName && data.player.playerName !== playerName) {
          useAuthStore.getState().setPlayerName(data.player.playerName);
        }
        if (data.player?.eventId && !eventId) {
          useAuthStore.setState({ eventId: data.player.eventId });
        }

        const chalData = data.challenges || [];
        setChallenges(chalData);
        const solved = new Set<string>(chalData.filter((c: any) => c.solved).map((c: any) => c.id));
        setSolvedIds(solved);

        const isVisible = data.scoreboard?.visible ?? true;
        setScoreboardVisible(isVisible);
        setUserRank(isVisible ? (data.scoreboard?.userRank ?? null) : null);
        setAnnouncements(data.announcements || []);

        const currentEventId = data.player?.eventId || eventId;
        if (currentEventId && !channel) {
          channel = supabase
            .channel(`dashboard_announcements:${currentEventId}`)
            .on(
              'postgres_changes',
              { event: 'INSERT', schema: 'public', table: 'announcements', filter: `event_id=eq.${currentEventId}` },
              (payload: any) => {
                setAnnouncements(prev => [payload.new, ...prev]);
              }
            )
            .subscribe();
        }
      } catch (err) {
        console.error('Failed to load dashboard:', err);
      }
    };


    fetchDashboardData();

    return () => {
      if (channel) {
        supabase.removeChannel(channel);
      }
    };
  }, [eventId, playerId]);

  const solvedChallenges = challenges
    .filter((c) => solvedIds.has(c.id) || c.solved)
    .sort((a, b) => {
      if (!a.solved_at && !b.solved_at) return 0;
      if (!a.solved_at) return 1;
      if (!b.solved_at) return -1;
      return new Date(b.solved_at).getTime() - new Date(a.solved_at).getTime();
    });
  const totalPoints = solvedChallenges.reduce((sum, c) => sum + (c.points || 0), 0);
  const solvePercentage = challenges.length > 0
    ? Math.round((solvedChallenges.length / challenges.length) * 100)
    : 0;

  // Compute category statistics for charts
  const categoryStats: CategoryStat[] = Array.from(
    challenges.reduce((acc, c) => {
      const isSolved = solvedIds.has(c.id) || c.solved;
      const catName = (c.category_name && c.category_name.trim()) || 'General';
      const existing = acc.get(catName) || {
        name: catName,
        total: 0,
        solved: 0,
        totalPoints: 0,
        earnedPoints: 0,
        color: '',
      };
      existing.total += 1;
      existing.totalPoints += (c.points || 0);
      if (isSolved) {
        existing.solved += 1;
        existing.earnedPoints += (c.points || 0);
      }
      acc.set(catName, existing);
      return acc;
    }, new Map<string, CategoryStat>()).values()
  ).map((cat, i) => ({
    ...cat,
    color: CATEGORY_COLORS[i % CATEGORY_COLORS.length],
  }));

  return (
    <div style={{ minHeight: '100vh', position: 'relative' }}>
      <Navbar />

      <div className="container" style={{ paddingTop: 'var(--space-8)', paddingBottom: 'var(--space-12)' }}>
        {/* Operative Welcome Header */}
        <div
          className="card"
          style={{
            marginBottom: 'var(--space-8)',
            padding: '28px 32px',
            backgroundColor: 'var(--color-bg-card)',
            borderColor: 'var(--color-border)',
          }}
        >
          <div>

            <h1 style={{ fontSize: 'clamp(1.75rem, 3.5vw, 2.3rem)', color: '#fff', margin: 0 }}>
              Welcome back, <span style={{ color: 'var(--color-neon)' }}>{playerName || 'Agent'}</span>
            </h1>
          </div>
        </div>

        {/* The High-Impact Stat Cards Grid */}
        <div className="stats-grid" style={{ marginBottom: 'var(--space-8)' }}>
          {/* Card 1: Total Score */}
          <div className="stat-card" id="stat-total-score">
            <div className="stat-card__label" style={{ marginBottom: '6px' }}>Total Score</div>
            <div className="stat-card__value" style={{ color: '#ffffff' }}>{totalPoints}</div>
          </div>

          {/* Card 2: Solved Challenges */}
          <div className="stat-card" id="stat-challenges-solved">
            <div className="stat-card__label" style={{ marginBottom: '6px' }}>Solved</div>
            <div className="stat-card__value" style={{ color: '#ffffff' }}>
              {solvedChallenges.length} <span style={{ fontSize: '1.2rem', color: 'var(--color-text-muted)' }}>/ {challenges.length}</span>
            </div>
           
          </div>

          {/* Card 3: Categories / Sectors */}
          <div className="stat-card" id="stat-active-categories">
            <div className="stat-card__label" style={{ marginBottom: '6px' }}>Categories</div>
            <div className="stat-card__value" style={{ color: '#ffffff' }}>
              {categoryStats.length}
            </div>
            
          </div>

          {/* Card 4: Current Event Rank */}
          {scoreboardVisible && (
            <div className="stat-card" id="stat-event-rank">
              <div className="stat-card__label" style={{ marginBottom: '6px' }}>Current Rank</div>
              <div className="stat-card__value" style={{ color: '#ffffff' }}>
                {userRank ? `#${userRank}` : '—'}
              </div>
            </div>
          )}
        </div>

        {/* 2-Column Section: Category Pie Chart + Sector Score Graph */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: 'var(--space-6)', marginBottom: 'var(--space-8)' }}>
          {/* Card 1: Donut / Pie Chart */}
          <div className="card">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 'var(--space-5)' }}>
              <div>
                <h2 style={{ fontSize: '1.15rem', color: '#fff' }}>Category Clearance</h2>
              </div>
              <PieChart size={20} color="var(--color-cyan)" />
            </div>

            <CategoryPieChart
              stats={categoryStats}
              totalChallenges={challenges.length}
              solvePercentage={solvePercentage}
            />
          </div>

          {/* Card 2: Recent Activity */}
          <div className="card">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 'var(--space-4)' }}>
              <div>
                <h2 style={{ fontSize: '1.15rem', color: '#fff' }}>Recent Activity</h2>
                <p style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)', fontFamily: 'var(--font-mono)' }}>
                  Captured flags
                </p>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', fontFamily: 'var(--font-mono)' }}>
                  {solvedChallenges.length} {solvedChallenges.length === 1 ? 'solve' : 'solves'}
                </span>
                <Clock size={18} color="var(--color-neon)" />
              </div>
            </div>

            {solvedChallenges.length === 0 ? (
              <div
                style={{
                  padding: '36px 16px',
                  textAlign: 'center',
                  background: 'rgba(255, 255, 255, 0.02)',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid rgba(255, 255, 255, 0.05)',
                  fontSize: '0.8rem',
                  color: 'var(--color-text-muted)',
                  fontFamily: 'var(--font-mono)',
                }}
              >
                No challenges captured yet.
              </div>
            ) : (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px',
                  maxHeight: '230px',
                  overflowY: 'auto',
                  paddingRight: '4px',
                }}
              >
                {solvedChallenges.map((c) => {
                  const timeAgo = c.solved_at
                    ? safeFormatDistanceToNow(c.solved_at)
                    : null;
                  const cat = c.category_name || 'General';

                  return (
                    <div
                      key={c.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '10px 14px',
                        borderRadius: 'var(--radius-sm)',
                        background: 'rgba(255, 255, 255, 0.02)',
                        border: '1px solid rgba(255, 255, 255, 0.05)',
                        fontSize: '0.82rem',
                        fontFamily: 'var(--font-mono)',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, overflow: 'hidden' }}>
                        <span style={{ color: '#00ff66', fontWeight: 700, flexShrink: 0 }}>✓</span>
                        <span style={{ color: '#fff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          <span style={{ color: 'var(--color-text-muted)' }}>{cat}</span>
                          <span style={{ color: 'rgba(255, 255, 255, 0.25)', margin: '0 6px' }}>—</span>
                          <span>{c.title}</span>
                        </span>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexShrink: 0, marginLeft: '12px' }}>
                        {timeAgo && (
                          <span style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)' }}>
                            {timeAgo}
                          </span>
                        )}
                        <span style={{ fontWeight: 700, color: '#fff' }}>
                          +{c.points || 0}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Live Broadcasts Feed */}
        {announcements.length > 0 && (
          <div style={{ marginTop: 'var(--space-6)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: 'var(--space-3)' }}>
              <Megaphone size={16} color="var(--color-cyan)" />
              <h2 style={{ fontSize: '1.1rem', color: '#fff', margin: 0 }}>Mission Updates & Intel</h2>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
              {announcements.map((a) => (
                <div key={a.id} className="announcement announcement--new">
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                    <span style={{ fontSize: '0.72rem', color: 'var(--color-cyan)', fontFamily: 'var(--font-mono)', fontWeight: 600 }}>
                      SYSTEM BROADCAST
                    </span>
                    <span style={{ fontSize: '0.68rem', color: 'var(--color-text-muted)', fontFamily: 'var(--font-mono)' }}>
                      {a.created_at ? safeFormatDistanceToNow(a.created_at) : ''}
                    </span>
                  </div>
                  <p style={{ color: 'var(--color-text-primary)', fontSize: '0.92rem', margin: 0 }}>
                    <LinkifiedText text={a.message} />
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
