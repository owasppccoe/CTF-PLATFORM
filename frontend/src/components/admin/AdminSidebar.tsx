import { useState, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, Sword, Users, Calendar, Megaphone,
  MessageSquare, FileText, LogOut, MousePointer2, Trophy
} from 'lucide-react';
import { useAuthStore } from '../../store/authStore';
import { useCursorStore, CursorMode } from '../../store/cursorStore';
import { adminApi } from '../../lib/api';

const waspLogo = '/owasp-wasp.png';

interface NavGroup {
  title: string;
  items: Array<{
    to: string;
    icon: React.ReactNode;
    label: string;
    exact?: boolean;
    id: string;
    badgeKey?: 'tickets';
  }>;
}

export default function AdminSidebar() {
  const location = useLocation();
  const navigate = useNavigate();
  const { adminLogout } = useAuthStore();
  const { cursorMode, setCursorMode } = useCursorStore();
  const [counts, setCounts] = useState<{ tickets?: number }>({});

  useEffect(() => {
    const fetchCounts = async () => {
      try {
        const tick = await adminApi.get('/api/admin/support/tickets?status=open');
        setCounts({
          tickets: tick.data?.length || 0,
        });
      } catch { /* ignore */ }
    };
    fetchCounts();
    const interval = setInterval(fetchCounts, 30000);
    return () => clearInterval(interval);
  }, []);

  const handleLogout = async () => {
    try { await adminApi.post('/api/admin/auth/logout'); } catch { /* ignore */ }
    adminLogout();
    navigate('/admin/login');
  };

  const navGroups: NavGroup[] = [
    {
      title: 'Management',
      items: [
        { to: '/admin', icon: <LayoutDashboard size={16} />, label: 'Dashboard', exact: true, id: 'admin-nav-dashboard' },
        { to: '/admin/events', icon: <Calendar size={16} />, label: 'Events', id: 'admin-nav-events' },
        { to: '/admin/challenges', icon: <Sword size={16} />, label: 'Challenges', id: 'admin-nav-challenges' },
        { to: '/admin/players', icon: <Users size={16} />, label: 'Players', id: 'admin-nav-players' },
        { to: '/admin/announcements', icon: <Megaphone size={16} />, label: 'Announcements', id: 'admin-nav-announcements' },
        { to: '/admin/scoreboard', icon: <Trophy size={16} />, label: 'Scoreboard', id: 'admin-nav-scoreboard' },
      ],
    },
    {
      title: 'Support & System',
      items: [
        { to: '/admin/support', icon: <MessageSquare size={16} />, label: 'Support Tickets', id: 'admin-nav-support', badgeKey: 'tickets' },
        { to: '/admin/audit', icon: <FileText size={16} />, label: 'Audit Log', id: 'admin-nav-audit' },
      ],
    },
  ];

  return (
    <aside className="sidebar">
      {/* Brand Header */}
      <div className="sidebar__logo">
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <img
            src={waspLogo}
            alt="OWASP Wasp"
            style={{
              width: '28px',
              height: '28px',
              objectFit: 'contain',
            }}
          />
          <div>
            <div style={{
              fontFamily: 'var(--font-heading)',
              fontWeight: 700,
              color: '#ffffff',
              fontSize: '0.95rem',
              letterSpacing: '-0.01em',
            }}>
              Platform Admin
            </div>
            <div style={{
              fontSize: '0.72rem',
              color: 'var(--color-text-muted)',
            }}>
              Control Center
            </div>
          </div>
        </div>
      </div>

      {/* Navigation */}
      <nav style={{ flex: 1, paddingBottom: 'var(--space-4)' }}>
        {navGroups.map((group, idx) => (
          <div key={group.title} style={{ marginTop: idx > 0 ? 'var(--space-3)' : 0 }}>
            <div className="sidebar__group-title">{group.title}</div>
            {group.items.map(item => {
              const isActive = item.exact
                ? location.pathname === item.to
                : location.pathname.startsWith(item.to);
              
              const badgeVal = item.badgeKey ? counts[item.badgeKey] : undefined;

              return (
                <Link
                  key={item.to}
                  id={item.id}
                  to={item.to}
                  className={`sidebar__nav-item ${isActive ? 'sidebar__nav-item--active' : ''}`}
                >
                  <span style={{ color: isActive ? 'var(--color-purple-light)' : 'var(--color-text-muted)', display: 'flex', alignItems: 'center' }}>
                    {item.icon}
                  </span>
                  <span>{item.label}</span>
                  
                  {badgeVal !== undefined && badgeVal > 0 && (
                    <span
                      className="sidebar__nav-badge"
                      style={{
                        background: 'rgba(245, 158, 11, 0.15)',
                        color: 'var(--color-amber)',
                        border: '1px solid rgba(245, 158, 11, 0.3)',
                      }}
                    >
                      {badgeVal}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Cursor Style Panel */}
      <div style={{ padding: '14px var(--space-5)', borderTop: '1px solid var(--color-border)' }}>
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '6px',
          marginBottom: '10px',
          color: 'var(--color-text-muted)',
          fontSize: '0.7rem',
          fontFamily: 'var(--font-mono)',
          textTransform: 'uppercase',
          letterSpacing: '0.08em',
        }}>
          <MousePointer2 size={12} />
          Cursor Style
        </div>
        <div style={{ display: 'flex', gap: '6px' }}>
          {([
            { mode: 'normal' as CursorMode, label: 'Normal', emoji: '🖱️' },
            { mode: 'box' as CursorMode, label: 'Box', emoji: '⊡' },
            { mode: 'cyber' as CursorMode, label: 'Cyber', emoji: '◎' },
          ]).map(({ mode, label, emoji }) => {
            const isActive = cursorMode === mode;
            return (
              <button
                key={mode}
                id={`admin-cursor-${mode}`}
                onClick={() => setCursorMode(mode)}
                title={`Switch to ${label} cursor`}
                style={{
                  flex: 1,
                  padding: '5px 4px',
                  borderRadius: '5px',
                  border: isActive
                    ? '1px solid rgba(139, 92, 246, 0.6)'
                    : '1px solid var(--color-border)',
                  background: isActive
                    ? 'rgba(139, 92, 246, 0.15)'
                    : 'transparent',
                  color: isActive ? 'var(--color-purple-light)' : 'var(--color-text-muted)',
                  fontSize: '0.68rem',
                  fontFamily: 'var(--font-mono)',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '3px',
                  transition: 'all 0.2s ease',
                }}
                onMouseEnter={e => {
                  if (!isActive) {
                    e.currentTarget.style.borderColor = 'rgba(139, 92, 246, 0.3)';
                    e.currentTarget.style.color = '#fff';
                  }
                }}
                onMouseLeave={e => {
                  if (!isActive) {
                    e.currentTarget.style.borderColor = 'var(--color-border)';
                    e.currentTarget.style.color = 'var(--color-text-muted)';
                  }
                }}
              >
                <span style={{ fontSize: '0.9rem' }}>{emoji}</span>
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Logout Footer */}
      <div style={{ padding: '12px var(--space-5)', borderTop: '1px solid var(--color-border)' }}>
        <button
          id="admin-logout-btn"
          className="btn btn--sm btn--ghost w-full"
          style={{
            justifyContent: 'flex-start',
            color: 'var(--color-text-secondary)',
            fontSize: '0.82rem',
          }}
          onClick={handleLogout}
        >
          <LogOut size={15} /> Log Out
        </button>
      </div>
    </aside>
  );
}


