import { create } from 'zustand';

interface AuthState {
  // Player auth
  token: string | null;
  playerId: string | null;
  eventId: string | null;
  playerName: string | null;

  // Admin auth
  adminToken: string | null;
  adminId: string | null;

  // Actions
  login: (token: string, playerId: string, eventId: string) => void;
  logout: () => void;
  adminLogin: (token: string) => void;
  adminLogout: () => void;
  setPlayerName: (name: string) => void;
}

/**
 * Client authentication store backed by Zustand + localStorage.
 *
 * Persists player and admin bearer tokens across page refreshes.
 * Security note: Because tokens live in localStorage rather than HttpOnly
 * cookies, keep strict Content-Security-Policy headers enabled on the
 * frontend and avoid injecting untrusted HTML to mitigate XSS risk.
 */
const initialPlayerToken = localStorage.getItem('player_token') || null;
const initialPlayerId = localStorage.getItem('player_id') || null;
const initialPlayerEventId = localStorage.getItem('player_event_id') || null;
const initialPlayerName = localStorage.getItem('player_name') || null;
const initialAdminToken = localStorage.getItem('admin_token') || null;

export const useAuthStore = create<AuthState>((set) => ({
  token: initialPlayerToken,
  playerId: initialPlayerId,
  eventId: initialPlayerEventId,
  playerName: initialPlayerName,
  adminToken: initialAdminToken,
  adminId: null,

  login: (token, playerId, eventId) => {
    localStorage.setItem('player_token', token);
    localStorage.setItem('player_id', playerId);
    localStorage.setItem('player_event_id', eventId);
    set({ token, playerId, eventId });
  },

  logout: () => {
    localStorage.removeItem('player_token');
    localStorage.removeItem('player_id');
    localStorage.removeItem('player_event_id');
    localStorage.removeItem('player_name');
    set({ token: null, playerId: null, eventId: null, playerName: null });
  },

  adminLogin: (token) => {
    localStorage.setItem('admin_token', token);
    set({ adminToken: token });
  },

  adminLogout: () => {
    localStorage.removeItem('admin_token');
    set({ adminToken: null, adminId: null });
  },

  setPlayerName: (name) => {
    localStorage.setItem('player_name', name);
    set({ playerName: name });
  },
}));
