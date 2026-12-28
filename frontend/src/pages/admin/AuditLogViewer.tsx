import { useState, useEffect } from 'react';
import { Search } from 'lucide-react';
import toast from 'react-hot-toast';
import { adminApi } from '../../lib/api';
import AdminSidebar from '../../components/admin/AdminSidebar';
import { format } from 'date-fns';

interface AuditEntry {
  id: string;
  action: string;
  target_table: string | null;
  target_id: string | null;
  metadata: Record<string, unknown> | null;
  ip: string;
  created_at: string;
  admins?: { email: string };
}

export default function AuditLogViewer() {
  const [logs, setLogs] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionFilter, setActionFilter] = useState('');
  const [page, setPage] = useState(0);
  const PAGE_SIZE = 50;

  const fetchLogs = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        limit: String(PAGE_SIZE),
        offset: String(page * PAGE_SIZE),
      });
      if (actionFilter) params.append('action', actionFilter);
      const res = await adminApi.get(`/api/admin/audit?${params}`);
      setLogs(res.data);
    } catch {
      toast.error('Failed to load audit log');
    } finally { setLoading(false); }
  };

  useEffect(() => { fetchLogs(); }, [page, actionFilter]);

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
              Audit Log
            </h1>
            <p style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)', marginTop: '4px' }}>
              Detailed records of all administrative actions and security operations.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center' }}>
            <div style={{ position: 'relative', width: 220 }}>
              <Search size={14} color="var(--color-text-muted)" style={{ position: 'absolute', left: 10, top: 10 }} />
              <input type="text" className="form-input" placeholder="Filter by action..."
                value={actionFilter} onChange={e => { setActionFilter(e.target.value); setPage(0); }}
                style={{ paddingLeft: 30, fontSize: '0.85rem' }} />
            </div>
          </div>
        </div>

        {/* Audit Table */}
        <div className="table-wrapper">
          <table>
            <thead>
              <tr>
                <th>Action</th>
                <th>Administrator</th>
                <th>Target Object</th>
                <th>IP Address</th>
                <th>Date & Time</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={5} style={{ textAlign: 'center', padding: '24px', color: 'var(--color-text-muted)' }}>Loading audit log...</td></tr>
              ) : logs.length === 0 ? (
                <tr><td colSpan={5} style={{ textAlign: 'center', padding: '32px', color: 'var(--color-text-muted)' }}>No audit log entries recorded.</td></tr>
              ) : logs.map(log => (
                <tr key={log.id}>
                  <td>
                    <span style={{ fontSize: '0.82rem', fontWeight: 600, color: '#818cf8' }}>
                      {log.action}
                    </span>
                  </td>
                  <td style={{ color: '#ffffff', fontSize: '0.82rem' }}>{log.admins?.email ?? '—'}</td>
                  <td style={{ fontFamily: 'var(--font-mono)', fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>
                    {log.target_table ?? '—'}
                    {log.target_id && (
                      <span style={{ color: 'var(--color-text-muted)', display: 'block', fontSize: '0.7rem' }}>
                        {log.target_id.slice(0, 8)}...
                      </span>
                    )}
                  </td>
                  <td style={{ fontFamily: 'var(--font-mono)', fontSize: '0.8rem' }}>{log.ip}</td>
                  <td style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
                    {format(new Date(log.created_at), 'MMM d, yyyy HH:mm:ss')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div style={{ display: 'flex', gap: 'var(--space-3)', justifyContent: 'center', marginTop: 'var(--space-6)' }}>
          <button className="btn btn--ghost btn--xs" onClick={() => setPage(p => Math.max(0, p - 1))} disabled={page === 0}>
            ← Previous
          </button>
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.8rem', color: 'var(--color-text-muted)', alignSelf: 'center' }}>
            Page {page + 1}
          </span>
          <button className="btn btn--ghost btn--xs" onClick={() => setPage(p => p + 1)} disabled={logs.length < PAGE_SIZE}>
            Next →
          </button>
        </div>
      </main>
    </div>
  );
}

