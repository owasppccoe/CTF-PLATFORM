import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Shield, Lock, AlertCircle, Mail, Key, ArrowRight } from 'lucide-react';
import toast from 'react-hot-toast';
import { adminApi } from '../../lib/api';
import { useAuthStore } from '../../store/authStore';

const waspLogo = '/owasp-wasp.png';

export default function AdminLoginPage() {
  const navigate = useNavigate();
  const { adminLogin } = useAuthStore();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [totpRequired, setTotpRequired] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const payload: { email: string; password: string; totp_code?: string } = {
        email,
        password,
      };
      if (totpRequired && totpCode.trim()) {
        payload.totp_code = totpCode.trim();
      }

      const res = await adminApi.post('/api/admin/auth/login', payload);

      if (res.data.totp_required) {
        setTotpRequired(true);
        toast('Two-factor authentication required', { icon: '🛡️' });
        return;
      }

      if (res.data.token) {
        adminLogin(res.data.token);
        toast.success('Admin authorization granted', { icon: '🔐' });
        navigate('/admin');
      }
    } catch (err: any) {
      const status = err.response?.status;
      const serverError = err.response?.data;

      if (status === 401) {
        setError(serverError?.error || (totpRequired ? 'Invalid 2FA code' : 'Invalid admin email or password'));
      } else if (status === 429) {
        setError('Too many attempts. Please try again in 10 minutes.');
      } else {
        setError(serverError?.error || serverError?.message || err.message || 'Failed to connect to backend server');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-card" style={{ maxWidth: 440 }}>
        <div className="login-logo">
          <img
            src={waspLogo}
            alt="OWASP Wasp"
            style={{
              width: '44px',
              height: '44px',
              objectFit: 'contain',
              marginBottom: '16px',
            }}
          />

          <h1 style={{ color: '#ffffff', fontSize: '1.4rem', fontWeight: 600 }}>
            Platform Admin
          </h1>
          <p style={{ color: 'var(--color-text-muted)', fontSize: '0.85rem', marginTop: '4px' }}>
            {totpRequired ? 'Enter 6-digit Authenticator Code' : 'Sign in to access system management & control'}
          </p>
        </div>

        <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-5)', marginTop: 'var(--space-6)' }}>
          {!totpRequired ? (
            <>
              <div className="form-group">
                <label className="form-label" htmlFor="admin-email">
                  <Mail size={14} color="var(--color-text-muted)" /> Username / Email
                </label>
                <input
                  id="admin-email"
                  type="text"
                  className="form-input"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder="admin@example.com"
                  required
                  disabled={loading}
                  autoComplete="username"
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="admin-password">
                  <Key size={14} color="var(--color-text-muted)" /> Password
                </label>
                <input
                  id="admin-password"
                  type="password"
                  className="form-input"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  required
                  disabled={loading}
                  autoComplete="current-password"
                />
              </div>
            </>
          ) : (
            <div className="form-group">
              <label className="form-label" htmlFor="admin-totp">
                <Shield size={14} color="var(--color-text-muted)" /> Authenticator Code (2FA)
              </label>
              <input
                id="admin-totp"
                type="text"
                className="form-input"
                value={totpCode}
                onChange={e => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="123456"
                required
                autoFocus
                disabled={loading}
                autoComplete="one-time-code"
                style={{ letterSpacing: '0.3em', textAlign: 'center', fontSize: '1.2rem', fontWeight: 700 }}
              />
            </div>
          )}

          {error && (
            <div className="alert alert--error" role="alert">
              <AlertCircle size={15} />
              <span>{error}</span>
            </div>
          )}

          <button
            id="admin-login-submit"
            type="submit"
            className={`btn btn--primary btn--full btn--lg ${loading ? 'btn--loading' : ''}`}
            disabled={loading}
          >
            {!loading && (
              <>
                <Lock size={15} /> {totpRequired ? 'Verify & Continue' : 'Sign In to Admin Console'} <ArrowRight size={15} />
              </>
            )}
            {loading ? 'Authenticating...' : ''}
          </button>

          {totpRequired && (
            <button
              type="button"
              className="btn btn--secondary btn--full btn--sm"
              onClick={() => {
                setTotpRequired(false);
                setTotpCode('');
                setError(null);
              }}
              disabled={loading}
            >
              ← Back to Password
            </button>
          )}
        </form>

        <p style={{
          textAlign: 'center',
          marginTop: '24px',
          fontSize: '0.75rem',
          color: 'var(--color-text-muted)',
        }}>
          Protected area. Authorized administrative access only.
        </p>
      </div>
    </div>
  );
}
