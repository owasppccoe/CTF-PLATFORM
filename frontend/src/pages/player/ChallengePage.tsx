import { useState, useEffect, useMemo } from 'react';
import { CheckCircle, Lock, FileText } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { api } from '../../lib/api';
import { useAuthStore } from '../../store/authStore';
import ChallengeModal from '../../components/player/ChallengeModal';
import Navbar from '../../components/player/Navbar';
import { safeFormatDistanceToNow } from '../../lib/dateUtils';
import toast from 'react-hot-toast';
import LinkifiedText from '../../components/common/LinkifiedText';

interface Challenge {
  id: string;
  title: string;
  description: string;
  points: number;
  difficulty: 'easy' | 'medium' | 'hard';
  category_name: string;
  category_id: string;
  max_attempts: number | null;
  files: any[];
  solved?: boolean;
}

export default function ChallengePage() {
  const { eventId } = useAuthStore();
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [solvedIds, setSolvedIds] = useState<Set<string>>(new Set());
  const [selectedChallenge, setSelectedChallenge] = useState<Challenge | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filterStatus, setFilterStatus] = useState<'all' | 'unsolved' | 'solved'>('all');

  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [announcements, setAnnouncements] = useState<any[]>([]);

  useEffect(() => {
    if (!eventId) return;

    const fetchChallenges = async () => {
      try {
        const res = await api.get('/api/challenges');
        const data: Challenge[] = res.data || [];
        setChallenges(data);
        const solved = new Set<string>(data.filter(c => c.solved).map(c => c.id));
        setSolvedIds(solved);
      } catch (err: any) {
        setError(err.response?.data?.error ?? 'Failed to load challenges');
      } finally {
        setLoading(false);
      }
    };

    const fetchAnnouncements = async () => {
      try {
        const res = await api.get(`/api/announcements/${eventId}`);
        setAnnouncements(res.data);
      } catch { /* ignore */ }
    };

    fetchChallenges();
    fetchAnnouncements();

    // Supabase Realtime subscription for live announcements
    const channel = supabase
      .channel(`announcements:${eventId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'announcements', filter: `event_id=eq.${eventId}` },
        (payload) => {
          setAnnouncements(prev => [payload.new, ...prev]);
          toast.success('New announcement broadcasted!', { icon: '📢' });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [eventId]);

  const handleSolved = (challengeId: string) => {
    setSolvedIds(prev => new Set([...prev, challengeId]));
    setChallenges(prev =>
      prev.map(c => c.id === challengeId ? { ...c, solved: true } : c)
    );
    setSelectedChallenge(prev => prev && prev.id === challengeId ? { ...prev, solved: true } : prev);
  };

  // All unique category names from loaded challenges
  const allCategories = useMemo(() => {
    return Array.from(new Set(challenges.map(c => c.category_name).filter(Boolean))).sort();
  }, [challenges]);

  // Group by category and filter by solved / unsolved status
  const filtered = useMemo(() => {
    return challenges.filter(c => {
      const isSolved = solvedIds.has(c.id) || !!c.solved;
      if (filterStatus === 'solved' && !isSolved) return false;
      if (filterStatus === 'unsolved' && isSolved) return false;

      if (selectedCategory !== 'all' && c.category_name !== selectedCategory) {
        return false;
      }

      return true;
    });
  }, [challenges, solvedIds, filterStatus, selectedCategory]);

  const categories = useMemo(() => {
    return Array.from(new Set(filtered.map(c => c.category_name))).sort();
  }, [filtered]);

  return (
    <div style={{ minHeight: '100vh', position: 'relative' }}>
      <Navbar />

      <div className="container" style={{ paddingTop: 'var(--space-8)', paddingBottom: 'var(--space-12)' }}>
        {/* Announcements Banner */}
        {announcements.length > 0 && (
          <div style={{ marginBottom: 'var(--space-8)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: 'var(--space-3)' }}>
              <span className="radar-pulse" />
              <h3 style={{ fontFamily: 'var(--font-mono)', fontSize: '0.82rem', color: 'var(--color-cyan)', textTransform: 'uppercase', letterSpacing: '0.08em', margin: 0 }}>
                // Live Broadcasts
              </h3>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
              {announcements.slice(0, 2).map(a => (
                <div key={a.id} className="announcement announcement--new">
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                    <span style={{ fontSize: '0.7rem', color: 'var(--color-cyan)', fontFamily: 'var(--font-mono)', fontWeight: 600 }}>
                      SYSTEM ANNOUNCEMENT
                    </span>
                    <span style={{ fontSize: '0.68rem', color: 'var(--color-text-muted)', fontFamily: 'var(--font-mono)' }}>
                      {a.created_at ? safeFormatDistanceToNow(a.created_at) : ''}
                    </span>
                  </div>
                  <p style={{ color: 'var(--color-text-primary)', fontSize: '0.9rem', margin: 0 }}>
                    <LinkifiedText text={a.message} />
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Section Header */}
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          marginBottom: 'var(--space-6)', flexWrap: 'wrap', gap: 'var(--space-4)',
        }}>
          <div>
            <h1 style={{ color: '#fff', margin: 0 }}>
              Active <span style={{ color: 'var(--color-neon)' }}>Challenges</span>
            </h1>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
            {/* Category Dropdown Filter */}
            <select
              id="filter-category-player"
              className="form-select"
              style={{
                height: '34px',
                fontSize: '0.8rem',
                padding: '4px 10px',
                width: 'auto',
                minWidth: '130px',
                borderRadius: 'var(--radius-md)',
              }}
              value={selectedCategory}
              onChange={e => setSelectedCategory(e.target.value)}
            >
              <option value="all">All Categories</option>
              {allCategories.map(cat => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>

            {/* Status Filter: All / Unsolved / Solved */}
            <div style={{
              display: 'flex', gap: '4px',
              background: 'var(--color-bg-surface)',
              padding: '3px',
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--color-border)',
            }}>
              {[
                { id: 'all', label: 'All' },
                { id: 'unsolved', label: 'Unsolved' },
                { id: 'solved', label: 'Solved' },
              ].map(s => {
                const isActive = filterStatus === s.id;
                return (
                  <button
                    key={s.id}
                    id={`filter-status-${s.id}`}
                    className={`btn btn--sm ${isActive ? 'btn--primary' : 'btn--ghost'}`}
                    style={{
                      borderRadius: 'var(--radius-sm)',
                      padding: '4px 12px',
                      fontSize: '0.75rem',
                      textTransform: 'uppercase',
                    }}
                    onClick={() => setFilterStatus(s.id as any)}
                  >
                    {s.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Category Pills Quick Filter Bar */}
        {allCategories.length > 0 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: 'var(--space-6)', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', fontFamily: 'var(--font-mono)', textTransform: 'uppercase' }}>
              Category:
            </span>
            <button
              className={`badge ${selectedCategory === 'all' ? 'badge--cyan' : 'badge--ghost'}`}
              style={{ cursor: 'pointer', padding: '4px 10px', fontSize: '0.75rem' }}
              onClick={() => setSelectedCategory('all')}
            >
              All ({challenges.length})
            </button>
            {allCategories.map(cat => {
              const count = challenges.filter(c => c.category_name === cat).length;
              const isSel = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  className={`badge ${isSel ? 'badge--cyan' : 'badge--ghost'}`}
                  style={{ cursor: 'pointer', padding: '4px 10px', fontSize: '0.75rem' }}
                  onClick={() => setSelectedCategory(cat)}
                >
                  {cat} ({count})
                </button>
              );
            })}
          </div>
        )}

        {loading ? (
          <div className="empty-state">
            <div className="terminal-loader">INITIALIZING ARENA CHALLENGES...</div>
          </div>
        ) : error ? (
          <div className="alert alert--error" role="alert">{error}</div>
        ) : challenges.length === 0 ? (
          <div className="empty-state">
            <Lock size={48} color="var(--color-neon)" style={{ opacity: 0.5, animation: 'floatSlow 4s ease-in-out infinite' }} />
            <p style={{ marginTop: '16px' }}>No active challenges released in this event yet.</p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="empty-state">
            <p style={{ color: 'var(--color-text-secondary)', marginBottom: '14px' }}>
              No challenges match your active search and filter criteria.
            </p>
            <button
              className="btn btn--sm btn--outline"
              onClick={() => {
                setFilterStatus('all');
                setSelectedCategory('all');
              }}
            >
              Reset Filters
            </button>
          </div>
        ) : (
          categories.map(category => {
            const catChallenges = filtered.filter(c => c.category_name === category);
            if (catChallenges.length === 0) return null;
            return (
              <div key={category} className="category-section">
                <div className="category-section__title">
                  <span>{category}</span>
                  {(() => {
                    const solvedInCat = catChallenges.filter(c => solvedIds.has(c.id) || c.solved).length;
                    const allSolved = solvedInCat === catChallenges.length && catChallenges.length > 0;
                    return (
                      <span
                        className="badge badge--ghost"
                        style={{
                          fontSize: '0.68rem',
                          letterSpacing: '0.04em',
                          color: allSolved ? 'var(--color-text-secondary)' : 'var(--color-text-muted)',
                          border: '1px solid var(--color-border)',
                        }}
                      >
                        {solvedInCat}/{catChallenges.length} SOLVED
                      </span>
                    );
                  })()}
                </div>
                <div className="challenge-grid">
                  {catChallenges.map(challenge => {
                    const solved = solvedIds.has(challenge.id) || challenge.solved;
                    return (
                      <div
                        key={challenge.id}
                        id={`challenge-${challenge.id}`}
                        className={`challenge-card ${solved ? 'challenge-card--solved' : ''}`}
                        onClick={() => setSelectedChallenge({ ...challenge, solved })}
                        role="button"
                        tabIndex={0}
                        onKeyDown={e => e.key === 'Enter' && setSelectedChallenge({ ...challenge, solved })}
                      >
                        {/* Top row */}
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 'var(--space-3)' }}>
                          <span className={`badge badge--${challenge.difficulty}`}>{challenge.difficulty}</span>
                          {solved ? (
                            <span className="solved-pill">
                              <CheckCircle size={14} color="#00ff66" style={{ strokeWidth: 2.6 }} /> Solved
                            </span>
                          ) : (
                            <span style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', fontFamily: 'var(--font-mono)', fontWeight: 600 }}>
                              OPEN
                            </span>
                          )}
                        </div>

                        <div className="challenge-card__points">
                          {challenge.points} <span style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>PTS</span>
                        </div>
                        <div className="challenge-card__title">{challenge.title}</div>

                        {/* Bottom row — only rendered if there is relevant metadata */}
                        {(challenge.max_attempts != null || (challenge.files && challenge.files.length > 0)) && (
                          <div style={{
                            marginTop: 'auto',
                            paddingTop: 'var(--space-3)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            borderTop: '1px solid rgba(255, 255, 255, 0.05)',
                          }}>
                            {challenge.max_attempts != null ? (
                              <span style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', fontFamily: 'var(--font-mono)' }}>
                                {challenge.max_attempts} max attempts
                              </span>
                            ) : (
                              <span />
                            )}

                            {challenge.files?.length > 0 && (
                              <span style={{ fontSize: '0.7rem', color: 'var(--color-cyan)', display: 'flex', alignItems: 'center', gap: '4px', fontFamily: 'var(--font-mono)' }}>
                                <FileText size={11} /> {challenge.files.length} {challenge.files.length > 1 ? 'files' : 'file'}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })
        )}
      </div>

      {selectedChallenge && (
        <ChallengeModal
          challenge={selectedChallenge}
          onClose={() => setSelectedChallenge(null)}
          onSolved={handleSolved}
        />
      )}
    </div>
  );
}
