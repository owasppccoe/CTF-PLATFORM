import { lazy, Suspense } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuthStore } from './store/authStore';
import { useCursorStore } from './store/cursorStore';
import TargetCursor from './TargetCursor';
import CyberCursor from './pages/landing/CyberCursor';

// Code-split player pages (P1-B)
const LandingPage = lazy(() => import('./pages/landing/LandingPage'));
const LoginPage = lazy(() => import('./pages/player/LoginPage'));
const DashboardPage = lazy(() => import('./pages/player/DashboardPage'));
const ChallengePage = lazy(() => import('./pages/player/ChallengePage'));
const ScoreboardPage = lazy(() => import('./pages/player/ScoreboardPage'));
const SupportPage = lazy(() => import('./pages/player/SupportPage'));

// Code-split admin pages (P1-B)
const AdminLoginPage = lazy(() => import('./pages/admin/AdminLoginPage'));
const AdminDashboard = lazy(() => import('./pages/admin/AdminDashboard'));
const EventsManager = lazy(() => import('./pages/admin/EventsManager'));
const ChallengesManager = lazy(() => import('./pages/admin/ChallengesManager'));
const PlayersManager = lazy(() => import('./pages/admin/PlayersManager'));
const AnnouncementsManager = lazy(() => import('./pages/admin/AnnouncementsManager'));
const SupportInbox = lazy(() => import('./pages/admin/SupportInbox'));
const AuditLogViewer = lazy(() => import('./pages/admin/AuditLogViewer'));
const AdminScoreboard = lazy(() => import('./pages/admin/AdminScoreboard'));

function PageFallback() {
  return (
    <div style={{
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: '60vh',
      color: 'var(--color-neon, #00ff41)',
      fontFamily: 'var(--font-mono, monospace)',
      fontSize: '0.9rem',
      letterSpacing: '0.1em',
    }}>
      <div className="terminal-loader">LOADING MODULE...</div>
    </div>
  );
}


/**
 * Route guard: redirects unauthenticated players to login.
 */
function PlayerRoute({ children }: { children: React.ReactNode }) {
  const { token } = useAuthStore();
  if (!token) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

/**
 * Route guard: redirects unauthenticated admins to admin login.
 */
function AdminRoute({ children }: { children: React.ReactNode }) {
  const { adminToken } = useAuthStore();
  if (!adminToken) return <Navigate to="/admin/login" replace />;
  return <>{children}</>;
}

import ErrorBoundary from './components/common/ErrorBoundary';

export default function App() {
  const { cursorMode } = useCursorStore();

  return (
    <ErrorBoundary>
      {cursorMode === 'box' && (
        <TargetCursor 
          spinDuration={2}
          hideDefaultCursor={true}
          parallaxOn={true}
        />
      )}
      {cursorMode === 'cyber' && <CyberCursor />}
      <div className="cyber-grid" />
      <Suspense fallback={<PageFallback />}>
        <Routes>
          {/* Public */}
          <Route path="/" element={<LandingPage />} />
          <Route path="/landing" element={<LandingPage />} />
          <Route path="/login" element={<LoginPage />} />

          {/* Player routes */}
          <Route path="/dashboard" element={<PlayerRoute><DashboardPage /></PlayerRoute>} />
          <Route path="/challenges" element={<PlayerRoute><ChallengePage /></PlayerRoute>} />
          <Route path="/scoreboard" element={<PlayerRoute><ScoreboardPage /></PlayerRoute>} />
          <Route path="/support" element={<PlayerRoute><SupportPage /></PlayerRoute>} />

          {/* Admin routes */}
          <Route path="/admin/login" element={<AdminLoginPage />} />
          <Route path="/admin" element={<AdminRoute><AdminDashboard /></AdminRoute>} />
          <Route path="/admin/events" element={<AdminRoute><EventsManager /></AdminRoute>} />
          <Route path="/admin/challenges" element={<AdminRoute><ChallengesManager /></AdminRoute>} />
          <Route path="/admin/players" element={<AdminRoute><PlayersManager /></AdminRoute>} />
          <Route path="/admin/announcements" element={<AdminRoute><AnnouncementsManager /></AdminRoute>} />
          <Route path="/admin/support" element={<AdminRoute><SupportInbox /></AdminRoute>} />
          <Route path="/admin/audit" element={<AdminRoute><AuditLogViewer /></AdminRoute>} />
          <Route path="/admin/scoreboard" element={<AdminRoute><AdminScoreboard /></AdminRoute>} />

          {/* Catch-all */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </ErrorBoundary>
  );
}
