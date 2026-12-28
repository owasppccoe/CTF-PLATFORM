import { useState, useEffect } from 'react';
import {
  Sword, Calendar, MessageSquare, Activity,
  Plus, Megaphone, RefreshCw
} from 'lucide-react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { adminApi } from '../../lib/api';
import AdminSidebar from '../../components/admin/AdminSidebar';

interface Stats {
  events: number;
  active_events: number;
  challenges: number;
  open_tickets: number;
}

interface Event {
  id: string;
  name: string;
  status: 'draft' | 'active' | 'paused' | 'closed';
  start_time: string;
  end_time: string;
}

export default function AdminDashboard() {
  const [stats, setStats] = useState<Partial<Stats>>({});
  const [activeEventsList, setActiveEventsList] = useState<Event[]>([]);
  const [recentAudit, setRecentAudit] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchDashboardData = async () => {
    setLoading(true);
    try {
      const [statsRes, eventsRes, auditRes] = await Promise.all([
        adminApi.get('/api/admin/stats'),
        adminApi.get('/api/admin/events'),
        adminApi.get('/api/admin/audit?limit=8'),
      ]);

      const eventsData: Event[] = eventsRes.data || [];

      setStats(statsRes.data || {
        events: eventsData.length,
        active_events: eventsData.filter(e => e.status === 'active' || e.status === 'paused').length,
        challenges: 0,
        open_tickets: 0,
      });

      setActiveEventsList(eventsData.filter(e => e.status === 'active' || e.status === 'paused'));
      setRecentAudit(auditRes.data || []);
    } catch {
      toast.error('Failed to load dashboard data');
    } finally { setLoading(false); }
  };

  useEffect(() => { fetchDashboardData(); }, []);

  const statItems = [
    {
      label: 'Total Events',
      value: stats.events ?? 0,
      icon: <Calendar size={18} color="#8f96a3" />,
      to: '/admin/events',
    },
    {
      label: 'Active Events',
      value: stats.active_events ?? 0,
      icon: <Activity size={18} color="#8f96a3" />,
      to: '/admin/events',
    },
    {
      label: 'Total Challenges',
      value: stats.challenges ?? 0,
      icon: <Sword size={18} color="#60a5fa" />,
      to: '/admin/challenges',
    },
    {
      label: 'Open Support Tickets',
      value: stats.open_tickets ?? 0,
      icon: <MessageSquare size={18} color={stats.open_tickets ? '#fbbf24' : '#8f96a3'} />,
      to: '/admin/support',
    },
  ];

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
            <h1 style={{
              fontSize: '1.4rem',
              fontWeight: 600,
              color: '#ffffff',
              margin: 0,
            }}>
              Dashboard
            </h1>
            <p style={{ fontSize: '0.85rem', color: '#8f96a3', marginTop: '4px' }}>
              Overview of CTF operations, system metrics, and administrative activities.
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <Link to="/admin/events" className="btn btn--sm btn--primary" style={{ gap: '6px' }}>
              <Plus size={14} /> New Event
            </Link>

            <Link to="/admin/announcements" className="btn btn--sm btn--outline" style={{ gap: '6px' }}>
              <Megaphone size={14} /> Broadcast
            </Link>

            <button
              className="btn btn--sm btn--ghost"
              onClick={fetchDashboardData}
              title="Refresh Data"
              style={{ padding: '6px 10px' }}
            >
              <RefreshCw size={14} className={loading ? 'spin' : ''} />
            </button>
          </div>
        </div>

        {/* Stat Cards Grid */}
        <div className="stats-grid" style={{ marginBottom: '24px' }}>
          {statItems.map(stat => (
            <Link
              key={stat.label}
              to={stat.to}
              className="stat-card"
              style={{ textDecoration: 'none', color: 'inherit' }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <span style={{ fontSize: '0.78rem', color: '#8f96a3', fontWeight: 500 }}>
                  {stat.label}
                </span>
                {stat.icon}
              </div>
              <div style={{ fontSize: '1.6rem', fontWeight: 600, color: '#ffffff', lineHeight: 1 }}>
                {stat.value}
              </div>
            </Link>
          ))}
        </div>

        {/* Operational Panels */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))',
          gap: '20px',
          marginBottom: '24px',
        }}>
          
          {/* Active Events */}
          <div className="card">
            <div style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: '16px',
            }}>
              <h3 style={{ fontSize: '0.9rem', color: '#ffffff', margin: 0, fontWeight: 600 }}>
                Active Events
              </h3>
              <Link to="/admin/events" style={{ fontSize: '0.78rem', color: '#60a5fa' }}>
                View Events →
              </Link>
            </div>

            {activeEventsList.length === 0 ? (
              <div style={{ padding: '24px 0', textAlign: 'center', color: '#8f96a3', fontSize: '0.85rem' }}>
                No active CTF events currently.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {activeEventsList.map(evt => (
                  <div key={evt.id} style={{
                    padding: '10px 14px',
                    background: '#11131f',
                    border: '1px solid #1a1d2d',
                    borderRadius: '6px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}>
                    <div>
                      <div style={{ fontWeight: 600, color: '#ffffff', fontSize: '0.86rem' }}>{evt.name}</div>
                      <div style={{ fontSize: '0.72rem', color: '#8f96a3', marginTop: '2px' }}>
                        Ends {new Date(evt.end_time).toLocaleDateString()}
                      </div>
                    </div>
                    <span className={`badge ${evt.status === 'paused' ? 'badge--amber' : 'badge--green'}`}>
                      {evt.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

        </div>

        {/* Recent Audit Trail Table */}
        <div>
          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: '12px',
          }}>
            <h2 style={{ fontSize: '0.9rem', color: '#ffffff', margin: 0, fontWeight: 600 }}>
              Recent Audit Log
            </h2>
            <Link to="/admin/audit" style={{ fontSize: '0.78rem', color: '#60a5fa' }}>
              Full Log →
            </Link>
          </div>

          <div className="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th>Action</th>
                  <th>Admin</th>
                  <th>IP Address</th>
                  <th>Date & Time</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={4} style={{ textAlign: 'center', padding: '24px', color: '#8f96a3' }}>
                      Loading audit log...
                    </td>
                  </tr>
                ) : recentAudit.length === 0 ? (
                  <tr>
                    <td colSpan={4} style={{ textAlign: 'center', padding: '24px', color: '#8f96a3' }}>
                      No recent audit entries logged.
                    </td>
                  </tr>
                ) : recentAudit.map((log: any) => (
                  <tr key={log.id}>
                    <td>
                      <span style={{ fontSize: '0.8rem', fontWeight: 500, color: '#e2e8f0' }}>
                        {log.action}
                      </span>
                    </td>
                    <td style={{ color: '#8f96a3', fontSize: '0.82rem' }}>
                      {log.admins?.email ?? '—'}
                    </td>
                    <td style={{ fontSize: '0.8rem', color: '#8f96a3' }}>
                      {log.ip}
                    </td>
                    <td style={{ fontSize: '0.8rem', color: '#6e7687' }}>
                      {new Date(log.created_at).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

      </main>
    </div>
  );
}



