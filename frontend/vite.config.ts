import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
  },
  build: {
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          vendor: ['react', 'react-dom', 'react-router-dom', 'zustand', 'axios', 'react-hot-toast'],
          supabase: ['@supabase/supabase-js'],
          graphics: ['gsap'],
          icons: ['lucide-react'],
          dateUtils: ['date-fns'],
        },
      },
    },
  },
});
