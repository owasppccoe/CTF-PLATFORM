import { Link, useNavigate, useLocation } from 'react-router-dom';
import { LayoutDashboard, Terminal, Trophy, MessageSquare, LogOut } from 'lucide-react';
import { useAuthStore } from '../../store/authStore';
import { api } from '../../lib/api';
import toast from 'react-hot-toast';
import CursorToggle from '../common/CursorToggle';
import { useEffect, useState } from 'react';

const waspLogo = '/owasp-wasp.png';

type EventStatus = 'active' | 'paused' | 'closed' | 'draft' | null;

export default function Navbar() {
  const navigate = useNavigate();
  const location = useLocation();
  const { logout } = useAuthStore();
  const [eventStatus, setEventStatus] = useState<EventStatus>(null);

  // Poll event status every 30 seconds
  useEffect(() => {
    const fetchStatus = async () => {
      try {
        const res = await api.get('/api/event-status');
        setEventStatus(res.data?.status ?? null);
      } catch {
        // silently ignore — status stays null
      }
    };

    fetchStatus();
    const interval = setInterval(fetchStatus, 30_000);
    return () => clearInterval(interval);
  }, []);

  const handleLogout = async () => {
    try {
      await api.post('/api/auth/logout');
    } catch { /* ignore */ }
    logout();
    navigate('/login');
    toast.success('Logged out successfully');
  };

  const navLinks = [
    { to: '/dashboard', icon: <LayoutDashboard size={15} />, label: 'Dashboard', id: 'nav-dashboard' },
    { to: '/challenges', icon: <Terminal size={15} />, label: 'Challenges', id: 'nav-challenges' },
    { to: '/scoreboard', icon: <Trophy size={15} />, label: 'Scoreboard', id: 'nav-scoreboard' },
    { to: '/support', icon: <MessageSquare size={15} />, label: 'Support', id: 'nav-support' },
  ];

  const statusBadge = () => {
    if (eventStatus === 'active') {
      return (
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginRight: '12px' }}>
          <span className="radar-pulse" title="Arena Live" />
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.72rem', color: 'var(--color-neon)', letterSpacing: '0.05em' }}>
            LIVE
          </span>
        </div>
      );
    }
    if (eventStatus === 'paused') {
      return (
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginRight: '12px' }}>
          <span style={{
            display: 'inline-block',
            width: '8px',
            height: '8px',
            borderRadius: '50%',
            background: 'var(--color-amber)',
            boxShadow: '0 0 6px var(--color-amber)',
            animation: 'pauseBlink 1.2s ease-in-out infinite',
          }} title="Event Paused" />
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.72rem', color: 'var(--color-amber)', letterSpacing: '0.05em' }}>
            PAUSED
          </span>
        </div>
      );
    }
    if (eventStatus === 'closed') {
      return (
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginRight: '12px' }}>
          <span style={{
            display: 'inline-block',
            width: '8px',
            height: '8px',
            borderRadius: '50%',
            background: '#ef4444',
            boxShadow: '0 0 6px #ef4444',
          }} title="Event Ended" />
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.72rem', color: '#ef4444', letterSpacing: '0.05em' }}>
            ENDED
          </span>
        </div>
      );
    }
    // null / draft — show nothing
    return null;
  };

  return (
    <>
      <style>{`
        @keyframes pauseBlink {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.25; }
        }
      `}</style>
      <nav className="navbar">
        <div className="navbar__inner">
          <Link to="/challenges" className="navbar__logo" id="nav-brand-logo" style={{ display: 'flex', alignItems: 'center', gap: '10px', textDecoration: 'none' }}>
            <img
              src={waspLogo}
              alt="OWASP Wasp"
              style={{
                width: '32px',
                height: '32px',
                objectFit: 'contain',
                filter: 'brightness(2.2) drop-shadow(0 0 8px rgba(0, 255, 102, 0.35))',
              }}
            />
            <span style={{ letterSpacing: '-0.03em' }}>
              OWASP<span style={{ color: 'var(--color-neon)' }}>CTF</span>
            </span>
            <span className="navbar__logo-blink"></span>
          </Link>

          <div className="navbar__nav">
            {statusBadge()}

            {navLinks.map(link => {
              const isActive = location.pathname === link.to;
              return (
                <Link
                  key={link.to}
                  id={link.id}
                  to={link.to}
                  className={`btn btn--sm ${isActive ? 'navbar__link-active' : 'btn--ghost'}`}
                >
                  {link.icon} {link.label}
                </Link>
              );
            })}

            <CursorToggle variant="player" />

            <button
              id="nav-logout-btn"
              className="btn btn--sm btn--ghost"
              onClick={handleLogout}
              style={{ marginLeft: '6px' }}
              title="Disconnect session"
            >
              <LogOut size={14} /> Logout
            </button>
          </div>
        </div>
      </nav>
    </>
  );
}
