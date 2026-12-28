import { useState, useEffect, useMemo } from 'react';
import { Plus, Edit2, Trash2, Eye, EyeOff, X, Flag, Search, Users } from 'lucide-react';
import toast from 'react-hot-toast';
import { useSearchParams } from 'react-router-dom';
import { adminApi } from '../../lib/api';
import AdminSidebar from '../../components/admin/AdminSidebar';
import { safeFormatDistanceToNow } from '../../lib/dateUtils';

interface Category { id: string; name: string; event_id: string; }
interface Event { id: string; name: string; }
interface Challenge {
  id: string; event_id: string; category_id: string;
  title: string; description: string; points: number;
  difficulty: 'easy' | 'medium' | 'hard'; visible: boolean;
  max_attempts: number | null; created_at: string;
  categories?: { name: string };
  challenge_flags?: { flag_hash: string; flag_format_regex?: string } | null;
  solves_count?: number;
}

interface SolveDetail {
  id: string;
  submitted_at: string;
  player_id: string;
  players: { id: string; name: string; email: string } | null;
}

const emptyForm = {
  event_id: '', category_id: '', title: '', description: '',
  points: 100, difficulty: 'medium' as 'easy' | 'medium' | 'hard', visible: false,
  max_attempts: '', flag: '', flag_format_regex: '',
};

export default function ChallengesManager() {
  const [searchParams, setSearchParams] = useSearchParams();
  const urlEventId = searchParams.get('event_id');

  const [events, setEvents] = useState<Event[]>([]);
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [selectedEvent, setSelectedEvent] = useState('');
  const [loading, setLoading] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Challenge | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');

  // Search & Category Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState('all');

  // Solves Modal
  const [solvesModalChallenge, setSolvesModalChallenge] = useState<Challenge | null>(null);
  const [solvesList, setSolvesList] = useState<SolveDetail[]>([]);
  const [loadingSolves, setLoadingSolves] = useState(false);

  useEffect(() => {
    adminApi.get('/api/admin/events').then(r => {
      setEvents(r.data);
      if (urlEventId && r.data.some((ev: Event) => ev.id === urlEventId)) {
        setSelectedEvent(urlEventId);
      } else if (r.data.length > 0) {
        setSelectedEvent(r.data[0].id);
      }
    });
  }, [urlEventId]);

  useEffect(() => {
    if (!selectedEvent) return;
    setLoading(true);
    Promise.all([
      adminApi.get(`/api/admin/challenges?event_id=${selectedEvent}`),
      adminApi.get(`/api/admin/categories?event_id=${selectedEvent}`),
    ]).then(([c, cat]) => {
      setChallenges(c.data);
      setCategories(cat.data);
    }).finally(() => setLoading(false));
  }, [selectedEvent]);

  const openCreate = () => {
    setForm({ ...emptyForm, event_id: selectedEvent });
    setEditing(null);
    setShowForm(true);
  };

  const openEdit = (ch: Challenge) => {
    setForm({
      event_id: ch.event_id, category_id: ch.category_id ?? '',
      title: ch.title, description: ch.description ?? '',
      points: ch.points, difficulty: ch.difficulty,
      visible: ch.visible, max_attempts: ch.max_attempts?.toString() ?? '',
      flag: '', flag_format_regex: ch.challenge_flags?.flag_format_regex ?? '',
    });
    setEditing(ch);
    setShowForm(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        ...form,
        category_id: form.category_id || undefined,
        max_attempts: form.max_attempts ? Number(form.max_attempts) : null,
        flag: form.flag || undefined,
        flag_format_regex: form.flag_format_regex || undefined,
      };
      if (editing) {
        await adminApi.patch(`/api/admin/challenges/${editing.id}`, payload);
        toast.success('Challenge updated');
      } else {
        await adminApi.post('/api/admin/challenges', payload);
        toast.success('Challenge created');
      }
      setShowForm(false);
      adminApi.get(`/api/admin/challenges?event_id=${selectedEvent}`).then(r => setChallenges(r.data));
    } catch (err: any) {
      let msg = 'Failed to save challenge';
      if (err.response?.data?.error) {
        if (typeof err.response.data.error === 'string') {
          msg = err.response.data.error;
        } else if (err.response.data.error.fieldErrors) {
          msg = Object.entries(err.response.data.error.fieldErrors)
            .map(([field, errors]: any) => `${field}: ${errors.join(', ')}`)
            .join(' | ');
        }
      }
      toast.error(msg);
    } finally { setSaving(false); }
  };

  const toggleVisible = async (ch: Challenge) => {
    await adminApi.patch(`/api/admin/challenges/${ch.id}`, { visible: !ch.visible });
    setChallenges(prev => prev.map(c => c.id === ch.id ? { ...c, visible: !c.visible } : c));
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this challenge? This cannot be undone.')) return;
    await adminApi.delete(`/api/admin/challenges/${id}`);
    setChallenges(prev => prev.filter(c => c.id !== id));
    toast.success('Challenge deleted');
  };

  const addCategory = async () => {
    if (!newCategoryName.trim() || !selectedEvent) return;
    try {
      const res = await adminApi.post('/api/admin/categories', { event_id: selectedEvent, name: newCategoryName.trim() });
      setCategories(prev => [...prev, res.data]);
      setNewCategoryName('');
      toast.success('Category added');
    } catch { toast.error('Category already exists or failed'); }
  };

  const openSolvesModal = async (ch: Challenge) => {
    setSolvesModalChallenge(ch);
    setLoadingSolves(true);
    setSolvesList([]);
    try {
      const res = await adminApi.get(`/api/admin/challenges/${ch.id}/solves`);
      setSolvesList(res.data || []);
    } catch {
      toast.error('Failed to load challenge solves');
    } finally {
      setLoadingSolves(false);
    }
  };

  const filteredChallenges = useMemo(() => {
    return challenges.filter(ch => {
      if (selectedCategoryFilter !== 'all' && ch.category_id !== selectedCategoryFilter) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchTitle = ch.title?.toLowerCase().includes(q);
        const matchDesc = ch.description?.toLowerCase().includes(q);
        const matchCat = ch.categories?.name?.toLowerCase().includes(q);
        if (!matchTitle && !matchDesc && !matchCat) return false;
      }
      return true;
    });
  }, [challenges, selectedCategoryFilter, searchQuery]);

  return (
    <div className="admin-layout">
      <AdminSidebar />
      <main className="admin-content">
        {/* Header */}
        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          marginBottom: 'var(--space-6)',
          paddingBottom: 'var(--space-4)',
          borderBottom: '1px solid var(--color-border)',
        }}>
          <div>
            <h1 style={{ fontSize: '1.5rem', fontWeight: 700, color: '#ffffff', margin: 0 }}>
              Challenges
            </h1>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginTop: '6px' }}>
              <span style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)' }}>Target Event:</span>
              <select
                className="form-select"
                style={{ width: '220px', padding: '6px 12px', fontSize: '0.85rem' }}
                value={selectedEvent}
                onChange={e => {
                  setSelectedEvent(e.target.value);
                  setSearchParams({ event_id: e.target.value });
                }}
              >
                <option value="">Select event...</option>
                {events.map(ev => <option key={ev.id} value={ev.id}>{ev.name}</option>)}
              </select>
            </div>
          </div>
          <button className="btn btn--primary" onClick={openCreate} disabled={!selectedEvent} style={{ gap: '6px' }}>
            <Plus size={15} /> Create Challenge
          </button>
        </div>

        {/* Search, Category Filter & Category management */}
        {selectedEvent && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)', marginBottom: 'var(--space-6)' }}>
            {/* Filter controls row */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
              <div style={{ position: 'relative', width: '260px' }}>
                <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--color-text-muted)' }} />
                <input
                  id="search-challenges-admin"
                  type="text"
                  placeholder="Search challenges..."
                  className="form-input"
                  style={{ paddingLeft: '32px', paddingRight: searchQuery ? '28px' : '10px', height: '36px', fontSize: '0.82rem' }}
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    style={{ position: 'absolute', right: '8px', top: '50%', transform: 'translateY(-50%)', background: 'transparent', border: 'none', color: 'var(--color-text-muted)', cursor: 'pointer' }}
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '0.82rem', color: 'var(--color-text-muted)' }}>Category:</span>
                <select
                  id="filter-category-admin"
                  className="form-select"
                  style={{ height: '36px', fontSize: '0.82rem', minWidth: '150px' }}
                  value={selectedCategoryFilter}
                  onChange={e => setSelectedCategoryFilter(e.target.value)}
                >
                  <option value="all">All Categories ({challenges.length})</option>
                  {categories.map(cat => (
                    <option key={cat.id} value={cat.id}>{cat.name}</option>
                  ))}
                </select>
              </div>

              {(searchQuery || selectedCategoryFilter !== 'all') && (
                <button
                  className="btn btn--xs btn--ghost"
                  onClick={() => { setSearchQuery(''); setSelectedCategoryFilter('all'); }}
                  style={{ color: 'var(--color-cyan)' }}
                >
                  Clear Filters
                </button>
              )}
            </div>

            {/* Existing Categories tags row */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>Manage Categories:</span>
              {categories.map(cat => (
                <span
                  key={cat.id}
                  className={`badge ${selectedCategoryFilter === cat.id ? 'badge--cyan' : 'badge--ghost'}`}
                  style={{ cursor: 'pointer' }}
                  onClick={() => setSelectedCategoryFilter(selectedCategoryFilter === cat.id ? 'all' : cat.id)}
                  title="Click to filter by category"
                >
                  {cat.name}
                </span>
              ))}
              <div style={{ display: 'flex', alignItems: 'center', gap: '4px', marginLeft: '6px' }}>
                <input type="text" className="form-input" placeholder="New category..." value={newCategoryName}
                  onChange={e => setNewCategoryName(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && addCategory()}
                  style={{ width: 140, padding: '3px 8px', fontSize: '0.78rem', height: '28px' }} />
                <button className="btn btn--xs btn--ghost" onClick={addCategory} title="Add Category"><Plus size={13} /></button>
              </div>
            </div>
          </div>
        )}

        {/* Challenge table */}
        <div className="table-wrapper">
          <table>
            <thead>
              <tr>
                <th>Title</th>
                <th>Category</th>
                <th>Difficulty</th>
                <th>Points</th>
                <th>Solves</th>
                <th>Flag Set</th>
                <th>Visibility</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={8} style={{ textAlign: 'center', padding: '24px', color: 'var(--color-text-muted)' }}>Loading challenges...</td></tr>
              ) : filteredChallenges.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: '32px', color: 'var(--color-text-muted)' }}>
                    {challenges.length === 0 ? 'No challenges created for this event' : 'No challenges matched your search / category filter'}
                  </td>
                </tr>
              ) : filteredChallenges.map(ch => (
                <tr key={ch.id}>
                  <td style={{ color: '#ffffff', fontWeight: 600 }}>{ch.title}</td>
                  <td><span className="badge badge--ghost">{ch.categories?.name ?? '—'}</span></td>
                  <td>
                    <span className={`badge ${ch.difficulty === 'easy' ? 'badge--green' : ch.difficulty === 'medium' ? 'badge--amber' : 'badge--red'}`}>
                      {ch.difficulty}
                    </span>
                  </td>
                  <td style={{ color: '#ffffff', fontWeight: 600 }}>{ch.points}</td>
                  <td>
                    <button
                      className="btn btn--xs btn--ghost"
                      onClick={() => openSolvesModal(ch)}
                      title="View who solved this challenge"
                      style={{
                        gap: '5px',
                        color: (ch.solves_count ?? 0) > 0 ? 'var(--color-neon)' : 'var(--color-text-muted)',
                        fontWeight: 600,
                        border: '1px solid rgba(255, 255, 255, 0.08)',
                        padding: '3px 8px',
                      }}
                    >
                      <Users size={12} />
                      {ch.solves_count ?? 0} {ch.solves_count === 1 ? 'solve' : 'solves'}
                    </button>
                  </td>
                  <td>
                    <span style={{ color: ch.challenge_flags ? '#10b981' : '#ef4444', fontSize: '0.8rem', fontWeight: 500 }}>
                      {ch.challenge_flags ? '✓ Active' : '✗ Missing'}
                    </span>
                  </td>
                  <td>
                    <button className="btn btn--xs btn--ghost" onClick={() => toggleVisible(ch)}>
                      {ch.visible ? <Eye size={14} color="#10b981" /> : <EyeOff size={14} color="var(--color-text-muted)" />}
                    </button>
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: '4px' }}>
                      <button className="btn btn--xs btn--ghost" onClick={() => openEdit(ch)} title="Edit Challenge"><Edit2 size={13} /></button>
                      <button className="btn btn--xs btn--ghost" style={{ color: 'var(--color-red)' }} onClick={() => handleDelete(ch.id)} title="Delete Challenge"><Trash2 size={13} /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Modal */}
        {showForm && (
          <div className="modal-overlay">
            <div className="modal" style={{ maxWidth: 640 }}>
              <button className="modal__close" onClick={() => setShowForm(false)}><X size={18} /></button>
              <h2 style={{ marginBottom: 'var(--space-6)', fontSize: '1.15rem', color: '#ffffff' }}>
                {editing ? 'Edit Challenge' : 'Create Challenge'}
              </h2>
              <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
                <div className="form-group">
                  <label className="form-label">Challenge Title</label>
                  <input type="text" className="form-input" value={form.title} onChange={e => setForm(p => ({ ...p, title: e.target.value }))} required />
                </div>
                <div className="form-group">
                  <label className="form-label">Description</label>
                  <textarea className="form-textarea" value={form.description} onChange={e => setForm(p => ({ ...p, description: e.target.value }))} rows={4} />
                </div>
                <div className="grid-2">
                  <div className="form-group">
                    <label className="form-label">Category</label>
                    <select className="form-select" value={form.category_id} onChange={e => setForm(p => ({ ...p, category_id: e.target.value }))}>
                      <option value="">None</option>
                      {categories.map(cat => <option key={cat.id} value={cat.id}>{cat.name}</option>)}
                    </select>
                  </div>
                  <div className="form-group">
                    <label className="form-label">Difficulty</label>
                    <select className="form-select" value={form.difficulty} onChange={e => setForm(p => ({ ...p, difficulty: e.target.value as any }))}>
                      <option value="easy">Easy</option>
                      <option value="medium">Medium</option>
                      <option value="hard">Hard</option>
                    </select>
                  </div>
                </div>
                <div className="grid-2">
                  <div className="form-group">
                    <label className="form-label">Points</label>
                    <input type="number" className="form-input" value={form.points} onChange={e => setForm(p => ({ ...p, points: Number(e.target.value) }))} min={1} required />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Max Attempts</label>
                    <input type="number" className="form-input" value={form.max_attempts} onChange={e => setForm(p => ({ ...p, max_attempts: e.target.value }))} min={1} placeholder="Unlimited" />
                  </div>
                </div>
                <div className="form-group">
                  <label className="form-label">
                    <Flag size={13} style={{ display: 'inline', marginRight: '6px' }} />
                    Flag {editing ? '(leave blank to keep current)' : ''}
                  </label>
                  <input type="text" className="form-input" value={form.flag}
                    onChange={e => setForm(p => ({ ...p, flag: e.target.value }))}
                    placeholder="OWASP{your_flag_here}"
                    autoComplete="off" autoCorrect="off" spellCheck={false}
                    required={!editing} />
                </div>
                <div className="form-group">
                  <label className="form-label">Flag Format Hint (Regex)</label>
                  <input type="text" className="form-input" value={form.flag_format_regex}
                    onChange={e => setForm(p => ({ ...p, flag_format_regex: e.target.value }))}
                    placeholder="^CTF\{.+\}$" />
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '0.85rem' }}>
                  <input type="checkbox" checked={form.visible} onChange={e => setForm(p => ({ ...p, visible: e.target.checked }))} />
                  Visible to players immediately
                </label>
                <div style={{ display: 'flex', gap: 'var(--space-3)', marginTop: 'var(--space-2)' }}>
                  <button type="submit" className={`btn btn--primary ${saving ? 'btn--loading' : ''}`} disabled={saving}>
                    {saving ? 'Saving...' : (editing ? 'Save Changes' : 'Create Challenge')}
                  </button>
                  <button type="button" className="btn btn--ghost" onClick={() => setShowForm(false)}>Cancel</button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Solves Breakdown Modal */}
        {solvesModalChallenge && (
          <div className="modal-overlay">
            <div className="modal" style={{ maxWidth: 600 }}>
              <button className="modal__close" onClick={() => setSolvesModalChallenge(null)}>
                <X size={18} />
              </button>
              
              <div style={{ marginBottom: 'var(--space-5)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                  <span className={`badge ${solvesModalChallenge.difficulty === 'easy' ? 'badge--green' : solvesModalChallenge.difficulty === 'medium' ? 'badge--amber' : 'badge--red'}`}>
                    {solvesModalChallenge.difficulty}
                  </span>
                  <span className="badge badge--ghost">
                    {solvesModalChallenge.categories?.name ?? 'General'}
                  </span>
                  <span style={{ fontSize: '0.8rem', color: 'var(--color-neon)', fontFamily: 'var(--font-mono)' }}>
                    {solvesModalChallenge.points} pts
                  </span>
                </div>
                <h2 style={{ fontSize: '1.2rem', color: '#ffffff', margin: 0 }}>
                  Solvers: {solvesModalChallenge.title}
                </h2>
                <p style={{ fontSize: '0.82rem', color: 'var(--color-text-muted)', marginTop: '4px' }}>
                  {loadingSolves ? 'Loading solvers...' : `${solvesList.length} total ${solvesList.length === 1 ? 'solver' : 'solvers'}`}
                </p>
              </div>

              {loadingSolves ? (
                <div style={{ textAlign: 'center', padding: '36px', color: 'var(--color-text-muted)', fontSize: '0.85rem' }}>
                  Loading solver records...
                </div>
              ) : solvesList.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '36px', color: 'var(--color-text-muted)', fontSize: '0.85rem' }}>
                  No player has solved this challenge yet.
                </div>
              ) : (
                <div className="table-wrapper" style={{ maxHeight: '380px', overflowY: 'auto' }}>
                  <table>
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Player Name</th>
                        <th>Email</th>
                        <th>Solved At</th>
                      </tr>
                    </thead>
                    <tbody>
                      {solvesList.map((solve, idx) => (
                        <tr key={solve.id}>
                          <td style={{ width: '40px', color: idx < 3 ? 'var(--color-neon)' : 'var(--color-text-muted)', fontWeight: 700 }}>
                            #{idx + 1}
                          </td>
                          <td style={{ color: '#ffffff', fontWeight: 600 }}>
                            {solve.players?.name || 'Anonymous Operative'}
                          </td>
                          <td style={{ color: 'var(--color-text-muted)', fontSize: '0.82rem' }}>
                            {solve.players?.email || '—'}
                          </td>
                          <td style={{ color: 'var(--color-text-secondary)', fontSize: '0.78rem' }}>
                            {solve.submitted_at ? safeFormatDistanceToNow(solve.submitted_at) : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 'var(--space-5)' }}>
                <button className="btn btn--outline" onClick={() => setSolvesModalChallenge(null)}>
                  Close
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

