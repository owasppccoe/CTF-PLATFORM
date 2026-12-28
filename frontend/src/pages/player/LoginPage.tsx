import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { AlertCircle, ArrowLeft } from 'lucide-react';
import toast from 'react-hot-toast';
import { api } from '../../lib/api';
import { useAuthStore } from '../../store/authStore';

const waspLogo = '/owasp-wasp.png';

interface EventOption {
  id: string;
  name: string;
}

export default function LoginPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { login } = useAuthStore();

  const urlEvent = searchParams.get('event') ?? '';
  const urlEmail = searchParams.get('email') ?? '';
  const urlCode = searchParams.get('code') ?? '';

  const [email, setEmail] = useState(urlEmail);
  const [code, setCode] = useState(urlCode);
  const [eventId, setEventId] = useState(urlEvent);
  const [events, setEvents] = useState<EventOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sessionConflict, setSessionConflict] = useState(false);

  useEffect(() => {
    let isMounted = true;
    api.get('/api/auth/events')
      .then(res => {
        if (!isMounted) return;
        const list: EventOption[] = res.data?.events ?? [];
        setEvents(list);
        if (list.length > 0) {
          const matched = list.find(e => e.id === urlEvent);
          setEventId(matched ? matched.id : list[0].id);
        }
      })
      .catch(() => {});

    return () => {
      isMounted = false;
    };
  }, [urlEvent]);

  const handleLogin = async (force = false) => {
    const selectedEvent = events.find(e => e.id === eventId) || events[0];
    const targetEventId = selectedEvent?.id || eventId;

    if (!email || !code || !targetEventId) {
      setError('Please fill in all fields');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const endpoint = force ? '/api/auth/login/force' : '/api/auth/login';
      const res = await api.post(endpoint, {
        email: email.trim(),
        code: code.trim(),
        event_id: targetEventId.trim()
      });
      const { token, player_id, event_id } = res.data;

      login(token, player_id, event_id);
      toast.success('Logged in successfully');
      navigate('/challenges');
    } catch (err: any) {

      const status = err.response?.status;
      const serverError = err.response?.data?.error;

      if (status === 409 && serverError === 'session_conflict') {
        setSessionConflict(true);
        setError(null);
      } else if (status === 429) {
        setError('Too many attempts. Please wait a moment.');
      } else {
        setError(serverError === 'session_conflict'
          ? 'Active session detected on another device.'
          : (err.response?.data?.message ?? err.response?.data?.error ?? 'Invalid email or access code'));
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '24px',
      background: 'var(--color-bg)',
      position: 'relative',
    }}>
      <div style={{
        width: '100%',
        maxWidth: '390px',
        background: 'var(--color-bg-surface)',
        border: '1px solid var(--color-border)',
        borderRadius: '10px',
        padding: '36px 30px',
        boxShadow: '0 16px 40px rgba(0, 0, 0, 0.6)',
      }}>
        {/* Brand & Heading */}
        <div style={{ textAlign: 'center', marginBottom: '28px' }}>
          <Link to="/" style={{ display: 'inline-block' }}>
            <img
              src={waspLogo}
              alt="OWASP PCCOE"
              style={{
                width: '38px',
                height: '38px',
                objectFit: 'contain',
                filter: 'none',
                marginBottom: '12px',
              }}
            />
          </Link>
          <h1 style={{
            fontFamily: 'var(--font-heading)',
            fontSize: '1.5rem',
            fontWeight: 700,
            color: '#ffffff',
            margin: '0 0 6px 0',
            letterSpacing: '0.02em',
          }}>
            Sign In
          </h1>
          <p style={{
            margin: 0,
            fontSize: '0.82rem',
            color: 'var(--color-text-secondary)',
            fontFamily: 'var(--font-mono)',
          }}>
            OWASP CTF • OWASP PCCOE
          </p>
        </div>

        {/* Error Alert */}
        {error && (
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '10px 12px',
            borderRadius: '6px',
            background: 'rgba(239, 68, 68, 0.1)',
            border: '1px solid rgba(239, 68, 68, 0.3)',
            color: '#fca5a5',
            fontSize: '0.82rem',
            marginBottom: '18px',
            fontFamily: 'var(--font-mono)',
          }}>
            <AlertCircle size={15} color="#ef4444" style={{ flexShrink: 0 }} />
            <span>{error}</span>
          </div>
        )}

        {/* Form */}
        <form onSubmit={e => { e.preventDefault(); handleLogin(false); }} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label
              htmlFor="email"
              className="form-label"
              style={{ fontSize: '0.8rem', color: 'var(--color-text-secondary)' }}
            >
              Email Address
            </label>
            <input
              id="email"
              type="email"
              className="form-input cursor-target"
              placeholder="player@example.com"
              value={email}
              onChange={e => setEmail(e.target.value)}
              autoComplete="email"
              disabled={loading}
              required
              style={{ height: '42px', fontSize: '0.86rem' }}
            />
          </div>

          <div className="form-group" style={{ marginBottom: 0 }}>
            <label
              htmlFor="access-code"
              className="form-label"
              style={{ fontSize: '0.8rem', color: 'var(--color-text-secondary)' }}
            >
              Access Code
            </label>
            <input
              id="access-code"
              type="text"
              className="form-input cursor-target"
              placeholder="Enter your security access code"
              value={code}
              onChange={e => setCode(e.target.value)}
              autoComplete="off"
              disabled={loading}
              required
              style={{ height: '42px', fontSize: '0.86rem' }}
            />
          </div>

          {/* Competition Event Field */}
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label
              htmlFor="event-id"
              className="form-label"
              style={{ fontSize: '0.8rem', color: 'var(--color-text-secondary)' }}
            >
              Competition Event
            </label>
            {events.length > 0 ? (
              <select
                id="event-id"
                className="form-input cursor-target"
                value={events.some(e => e.id === eventId) ? eventId : (events[0]?.id ?? '')}
                onChange={e => setEventId(e.target.value)}
                disabled={loading}
                required
                style={{
                  height: '42px',
                  fontSize: '0.86rem',
                  backgroundColor: 'var(--color-bg-card, #0f121d)',
                  color: '#fff',
                }}
              >
                {events.map(ev => (
                  <option key={ev.id} value={ev.id} style={{ backgroundColor: '#0f121d', color: '#fff' }}>
                    {ev.name}
                  </option>
                ))}
              </select>
            ) : (
              <input
                id="event-id"
                type="text"
                className="form-input cursor-target"
                placeholder="Enter event access code or UUID"
                value={eventId}
                onChange={e => setEventId(e.target.value)}
                autoComplete="off"
                disabled={loading}
                required
                style={{ height: '42px', fontSize: '0.86rem' }}
              />
            )}
          </div>


          {/* Session Conflict Handling */}
          {sessionConflict ? (
            <div style={{ marginTop: '4px' }}>
              <p style={{ fontSize: '0.8rem', color: '#fde68a', marginBottom: '10px', lineHeight: 1.4 }}>
                Active session detected elsewhere. Force login?
              </p>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                <button
                  type="button"
                  className="btn btn--secondary cursor-target"
                  onClick={() => setSessionConflict(false)}
                  disabled={loading}
                  style={{ height: '38px', fontSize: '0.84rem' }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn--danger cursor-target"
                  onClick={() => handleLogin(true)}
                  disabled={loading}
                  style={{ height: '38px', fontSize: '0.84rem' }}
                >
                  {loading ? 'Logging in...' : 'Force Login'}
                </button>
              </div>
            </div>
          ) : (
            <button
              id="login-submit"
              type="submit"
              className="btn btn--primary cursor-target"
              disabled={loading}
              style={{
                height: '42px',
                width: '100%',
                marginTop: '6px',
                fontSize: '0.88rem',
                fontWeight: 600,
              }}
            >
              {loading ? 'Signing in...' : 'Sign In'}
            </button>
          )}
        </form>

        {/* Back Link */}
        <div style={{ textAlign: 'center', marginTop: '24px' }}>
          <Link
            to="/"
            className="cursor-target"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              fontSize: '0.8rem',
              color: 'var(--color-text-muted)',
              textDecoration: 'none',
              transition: 'color 0.2s',
            }}
            onMouseEnter={e => (e.currentTarget.style.color = '#ffffff')}
            onMouseLeave={e => (e.currentTarget.style.color = 'var(--color-text-muted)')}
          >
            <ArrowLeft size={13} /> Back to Home
          </Link>
        </div>
      </div>
    </div>
  );
}
