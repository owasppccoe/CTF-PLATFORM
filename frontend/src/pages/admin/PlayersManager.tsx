import { useState, useEffect, useMemo } from 'react';
import { Upload, RefreshCw, Plus, Ban, Download, Unlock, Search, X, Key, Copy } from 'lucide-react';
import toast from 'react-hot-toast';
import { adminApi } from '../../lib/api';
import AdminSidebar from '../../components/admin/AdminSidebar';
import { safeFormatDistanceToNow } from '../../lib/dateUtils';
import { escapeCsvCell, sanitizeFilename } from '../../lib/csv';

interface Player {
  id: string;
  revoked: boolean;
  invited_at: string;
  used_at: string | null;
  last_login_at: string | null;
  active_session_id: string | null;
  players: { id: string; email: string; name: string; global_banned: boolean };
  access_code?: string | null;
}

interface Event { id: string; name: string; }

export default function PlayersManager() {
  const [events, setEvents] = useState<Event[]>([]);
  const [selectedEvent, setSelectedEvent] = useState('');
  const [players, setPlayers] = useState<Player[]>([]);
  const [loading, setLoading] = useState(false);
  const [csvContent, setCsvContent] = useState('');
  const [loginBaseUrl, setLoginBaseUrl] = useState(window.location.origin);
  const [importing, setImporting] = useState(false);
  const [generatingCodes, setGeneratingCodes] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [showInvite, setShowInvite] = useState(false);
  const [inviteForm, setInviteForm] = useState({ email: '', name: '' });
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    adminApi.get('/api/admin/events').then(r => {
      setEvents(r.data);
      if (r.data.length > 0) setSelectedEvent(r.data[0].id);
    });
  }, []);

  useEffect(() => {
    if (!selectedEvent) return;
    setLoading(true);
    adminApi.get(`/api/admin/events/${selectedEvent}/players`)
      .then(r => setPlayers(r.data))
      .finally(() => setLoading(false));
  }, [selectedEvent]);

  const handleFileRead = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => setCsvContent(ev.target?.result as string);
    reader.readAsText(file);
  };

  const handleImport = async () => {
    if (!csvContent || !selectedEvent) return;
    setImporting(true);
    try {
      const res = await adminApi.post('/api/admin/players/import', {
        event_id: selectedEvent, csv_content: csvContent, login_base_url: loginBaseUrl,
      });
      toast.success(`Imported ${res.data.invited} players${res.data.errors.length > 0 ? `, ${res.data.errors.length} errors` : ''}`);
      setShowImport(false);
      setCsvContent('');
      adminApi.get(`/api/admin/events/${selectedEvent}/players`).then(r => setPlayers(r.data));
    } catch (err: any) {
      toast.error(err.response?.data?.error ?? 'Import failed');
    } finally { setImporting(false); }
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await adminApi.post('/api/admin/players/invite', {
        event_id: selectedEvent, email: inviteForm.email, name: inviteForm.name, login_base_url: loginBaseUrl,
      });
      toast.success('Player added successfully');
      setShowInvite(false);
      setInviteForm({ email: '', name: '' });
      adminApi.get(`/api/admin/events/${selectedEvent}/players`).then(r => setPlayers(r.data));
    } catch (err: any) {
      toast.error(err.response?.data?.error ?? 'Failed');
    }
  };

  const revokePlayer = async (epId: string) => {
    if (!confirm('Revoke this player\'s access?')) return;
    try {
      await adminApi.post(`/api/admin/players/${epId}/revoke`);
      toast.success('Player revoked');
      setPlayers(prev => prev.map(p => p.id === epId ? { ...p, revoked: true } : p));
    } catch (err: any) {
      toast.error(err.response?.data?.error || err.message || 'Failed to revoke player');
    }
  };

  const restorePlayer = async (epId: string) => {
    if (!confirm('Restore this player\'s access?')) return;
    try {
      await adminApi.post(`/api/admin/players/${epId}/restore`);
      toast.success('Player access restored');
      setPlayers(prev => prev.map(p => p.id === epId ? { ...p, revoked: false } : p));
    } catch (err: any) {
      toast.error(err.response?.data?.error || err.message || 'Failed to restore player');
    }
  };

  const resetSession = async (epId: string) => {
    await adminApi.post(`/api/admin/players/${epId}/reset-session`);
    toast.success('Session reset. Player can log in again.');
    setPlayers(prev => prev.map(p => p.id === epId ? { ...p, active_session_id: null } : p));
  };

  const regeneratePlayerCode = async (epId: string, email: string) => {
    if (!confirm(`Regenerate access code for ${email}? Any active session will be invalidated.`)) return;
    try {
      const res = await adminApi.post(`/api/admin/players/${epId}/regenerate-code`);
      toast.success(`New code generated: ${res.data.access_code}`);
      setPlayers(prev => prev.map(p => p.id === epId ? { ...p, access_code: res.data.access_code, active_session_id: null } : p));
    } catch (err: any) {
      toast.error(err.response?.data?.error || err.message || 'Failed to regenerate code');
    }
  };

  const handleGenerateCodes = async (forceAll: boolean = false) => {
    if (!selectedEvent) return;
    const msg = forceAll
      ? 'Regenerate access codes for ALL players in this event? Existing codes will be replaced.'
      : `Generate access codes for players currently missing one?`;
    if (!confirm(msg)) return;
    setGeneratingCodes(true);
    try {
      const res = await adminApi.post(`/api/admin/events/${selectedEvent}/players/generate-codes`, { force_all: forceAll });
      toast.success(res.data.message || 'Access codes generated successfully');
      const r = await adminApi.get(`/api/admin/events/${selectedEvent}/players`);
      setPlayers(r.data);
    } catch (err: any) {
      toast.error(err.response?.data?.error || err.message || 'Failed to generate codes');
    } finally {
      setGeneratingCodes(false);
    }
  };

  const missingCodeCount = useMemo(() => {
    return players.filter(p => !p.access_code || p.access_code.trim() === '').length;
  }, [players]);

  const handleExportCSV = () => {
    if (players.length === 0) {
      toast.error('No players to export');
      return;
    }
    const headers = ['Name', 'Email', 'Status', 'Access Code', 'Invited At', 'Used At'];
    const rows = players.map(p => [
      p.players.name ?? '',
      p.players.email,
      getStatus(p).label,
      p.access_code ?? '',
      p.invited_at,
      p.used_at ?? ''
    ]);
    
    const csvStr = [
      headers.map(escapeCsvCell).join(','),
      ...rows.map(row => row.map(escapeCsvCell).join(','))
    ].join('\n');
    
    const blob = new Blob([csvStr], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    const eventName = events.find(ev => ev.id === selectedEvent)?.name || 'event';
    const sanitizedName = sanitizeFilename(eventName);
    link.setAttribute('download', `players_${sanitizedName}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const getStatus = (p: Player) => {
    if (p.revoked) return { label: 'Revoked', badgeClass: 'badge--red' };
    if (p.active_session_id) return { label: 'Active', badgeClass: 'badge--green' };
    if (p.used_at) return { label: 'Logged in', badgeClass: 'badge--cyan' };
    return { label: 'Added', badgeClass: 'badge--ghost' };
  };

  const filteredPlayers = useMemo(() => {
    if (!searchQuery.trim()) return players;
    const q = searchQuery.toLowerCase().trim();
    return players.filter(p => {
      const name = p.players.name?.toLowerCase() || '';
      const email = p.players.email?.toLowerCase() || '';
      const code = p.access_code?.toLowerCase() || '';
      const status = getStatus(p).label.toLowerCase();
      return name.includes(q) || email.includes(q) || code.includes(q) || status.includes(q);
    });
  }, [players, searchQuery]);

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
              Players
            </h1>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginTop: '6px' }}>
              <span style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)' }}>Target Event:</span>
              <select
                className="form-select"
                style={{ width: '220px', padding: '6px 12px', fontSize: '0.85rem' }}
                value={selectedEvent}
                onChange={e => setSelectedEvent(e.target.value)}
              >
                <option value="">Select event...</option>
                {events.map(ev => <option key={ev.id} value={ev.id}>{ev.name}</option>)}
              </select>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
            {missingCodeCount > 0 && (
              <button
                className="btn btn--outline"
                onClick={() => handleGenerateCodes(false)}
                disabled={!selectedEvent || generatingCodes}
                style={{ gap: '6px', borderColor: 'var(--color-purple-light)', color: 'var(--color-purple-light)' }}
                title="Generate access codes for players missing one"
              >
                <Key size={14} /> {generatingCodes ? 'Generating...' : `Generate Missing Codes (${missingCodeCount})`}
              </button>
            )}
            <button className="btn btn--ghost" onClick={() => setShowInvite(true)} disabled={!selectedEvent} style={{ gap: '6px' }}>
              <Plus size={14} /> Add Player
            </button>
            <button className="btn btn--outline" onClick={() => setShowImport(true)} disabled={!selectedEvent} style={{ gap: '6px' }}>
              <Upload size={14} /> Import CSV
            </button>
            <button className="btn btn--primary" onClick={handleExportCSV} disabled={!selectedEvent || players.length === 0} style={{ gap: '6px' }}>
              <Download size={14} /> Export CSV
            </button>
          </div>
        </div>

        {/* Search Players Bar */}
        {selectedEvent && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: 'var(--space-5)' }}>
            <div style={{ position: 'relative', width: '280px' }}>
              <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--color-text-muted)' }} />
              <input
                id="search-players-admin"
                type="text"
                placeholder="Search players by name, email, code..."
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
            <span style={{ fontSize: '0.82rem', color: 'var(--color-text-muted)' }}>
              Showing {filteredPlayers.length} of {players.length} players
            </span>
          </div>
        )}

        {/* Players Table */}
        <div className="table-wrapper">
          <table>
            <thead>
              <tr>
                <th>Player Name</th>
                <th>Email Address</th>
                <th>Status</th>
                <th>Access Code</th>
                <th>Last Login</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={6} style={{ textAlign: 'center', padding: '24px', color: 'var(--color-text-muted)' }}>Loading players...</td></tr>
              ) : filteredPlayers.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: '32px', color: 'var(--color-text-muted)' }}>
                    {players.length === 0 ? 'No players registered for this event yet.' : 'No players match your search.'}
                  </td>
                </tr>
              ) : filteredPlayers.map(p => {
                const status = getStatus(p);
                return (
                  <tr key={p.id} style={{ opacity: p.revoked ? 0.5 : 1 }}>
                    <td style={{ fontWeight: 600, color: '#ffffff' }}>{p.players.name ?? '—'}</td>
                    <td style={{ fontFamily: 'var(--font-mono)', fontSize: '0.82rem' }}>{p.players.email}</td>
                    <td>
                      <span className={`badge ${status.badgeClass}`}>{status.label}</span>
                    </td>
                    <td style={{ fontFamily: 'var(--font-mono)', fontSize: '0.85rem', color: 'var(--color-purple-light)', fontWeight: 600 }}>
                      {p.access_code ? (
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                          <span>{p.access_code}</span>
                          <button
                            type="button"
                            className="btn btn--xs btn--ghost"
                            style={{ padding: '2px 4px', height: 'auto', color: 'var(--color-text-muted)', cursor: 'pointer' }}
                            title="Copy access code"
                            onClick={() => {
                              navigator.clipboard.writeText(p.access_code!);
                              toast.success('Access code copied to clipboard');
                            }}
                          >
                            <Copy size={12} />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="btn btn--xs btn--outline"
                          style={{ fontSize: '0.75rem', padding: '2px 8px', borderColor: 'var(--color-purple-light)', color: 'var(--color-purple-light)' }}
                          onClick={() => regeneratePlayerCode(p.id, p.players.email)}
                          title="Generate code for this player"
                        >
                          Generate
                        </button>
                      )}
                    </td>
                    <td style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
                      {p.last_login_at ? safeFormatDistanceToNow(p.last_login_at, { addSuffix: true }) : '—'}
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: '4px' }}>
                        <button
                          className="btn btn--xs btn--ghost"
                          style={{ color: 'var(--color-purple-light)' }}
                          onClick={() => regeneratePlayerCode(p.id, p.players.email)}
                          title="Regenerate Access Code"
                        >
                          <Key size={13} />
                        </button>
                        {p.active_session_id && !p.revoked && (
                          <button className="btn btn--xs btn--ghost" onClick={() => resetSession(p.id)} title="Reset Active Session">
                            <RefreshCw size={13} />
                          </button>
                        )}
                        {!p.revoked ? (
                          <button className="btn btn--xs btn--ghost" style={{ color: 'var(--color-red)' }} onClick={() => revokePlayer(p.id)} title="Revoke Access">
                            <Ban size={13} />
                          </button>
                        ) : (
                          <button className="btn btn--xs btn--ghost" style={{ color: '#10b981' }} onClick={() => restorePlayer(p.id)} title="Restore Access">
                            <Unlock size={13} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* CSV Import Modal */}
        {showImport && (
          <div className="modal-overlay">
            <div className="modal" style={{ maxWidth: 500 }}>
              <button className="modal__close" onClick={() => setShowImport(false)}>✕</button>
              <h2 style={{ color: '#ffffff', fontSize: '1.15rem', marginBottom: 'var(--space-4)' }}>Import Players (CSV)</h2>
              <p style={{ fontSize: '0.82rem', color: 'var(--color-text-muted)', marginBottom: 'var(--space-4)' }}>
                CSV file must contain columns: <code>email, name</code>
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
                <div className="form-group">
                  <label className="form-label">Select CSV File</label>
                  <input type="file" accept=".csv" onChange={handleFileRead}
                    style={{ color: 'var(--color-text-primary)', fontFamily: 'var(--font-mono)', fontSize: '0.85rem' }} />
                </div>
                <div className="form-group">
                  <label className="form-label">Login Base URL</label>
                  <input type="url" className="form-input" value={loginBaseUrl} onChange={e => setLoginBaseUrl(e.target.value)} />
                </div>
                {csvContent && (
                  <div style={{ background: 'var(--color-bg-surface)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-md)', padding: '12px', fontFamily: 'var(--font-mono)', fontSize: '0.75rem', color: 'var(--color-text-muted)', maxHeight: 120, overflow: 'auto' }}>
                    {csvContent.slice(0, 300)}...
                  </div>
                )}
                <div style={{ display: 'flex', gap: 'var(--space-3)', marginTop: 'var(--space-2)' }}>
                  <button className={`btn btn--primary ${importing ? 'btn--loading' : ''}`}
                    onClick={handleImport} disabled={!csvContent || importing}>
                    {importing ? 'Importing...' : 'Import & Generate Access Codes'}
                  </button>
                  <button className="btn btn--ghost" onClick={() => setShowImport(false)}>Cancel</button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Single Invite Modal */}
        {showInvite && (
          <div className="modal-overlay">
            <div className="modal" style={{ maxWidth: 420 }}>
              <button className="modal__close" onClick={() => setShowInvite(false)}>✕</button>
              <h2 style={{ color: '#ffffff', fontSize: '1.15rem', marginBottom: 'var(--space-5)' }}>Add Single Player</h2>
              <form onSubmit={handleInvite} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
                <div className="form-group">
                  <label className="form-label">Email Address</label>
                  <input type="email" className="form-input" value={inviteForm.email} onChange={e => setInviteForm(p => ({ ...p, email: e.target.value }))} required />
                </div>
                <div className="form-group">
                  <label className="form-label">Full Name (Optional)</label>
                  <input type="text" className="form-input" value={inviteForm.name} onChange={e => setInviteForm(p => ({ ...p, name: e.target.value }))} />
                </div>
                <div style={{ display: 'flex', gap: 'var(--space-3)', marginTop: 'var(--space-2)' }}>
                  <button type="submit" className="btn btn--primary">
                    <Plus size={14} /> Add Player
                  </button>
                  <button type="button" className="btn btn--ghost" onClick={() => setShowInvite(false)}>Cancel</button>
                </div>
              </form>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

