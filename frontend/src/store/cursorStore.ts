import { create } from 'zustand';

export type CursorMode = 'box' | 'normal' | 'cyber';

interface CursorState {
  cursorMode: CursorMode;
  toggleCursorMode: () => void;
  setCursorMode: (mode: CursorMode) => void;
}

const STORAGE_KEY = 'owasp_cursor_mode';

const getInitialCursorMode = (): CursorMode => {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'normal') return 'normal';
    if (saved === 'cyber') return 'cyber';
    // By default, the cursor should be the animated box cursor
    return 'box';
  } catch {
    return 'box';
  }
};

export const useCursorStore = create<CursorState>((set) => ({
  cursorMode: getInitialCursorMode(),

  toggleCursorMode: () => {
    set((state) => {
      const nextMode: CursorMode = state.cursorMode === 'box' ? 'normal' : 'box';
      try {
        localStorage.setItem(STORAGE_KEY, nextMode);
      } catch {
        // ignore localStorage access errors
      }
      return { cursorMode: nextMode };
    });
  },

  setCursorMode: (mode: CursorMode) => {
    try {
      localStorage.setItem(STORAGE_KEY, mode);
    } catch {
      // ignore
    }
    set({ cursorMode: mode });
  },
}));
