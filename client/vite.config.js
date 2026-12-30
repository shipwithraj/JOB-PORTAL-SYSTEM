import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The root launcher (npm run dev) may shift the API port if 5001 is taken and
// passes the real one through VITE_DEV_API_PORT.
const apiPort = process.env.VITE_DEV_API_PORT || '5001';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5174,
    proxy: {
      '/api': { target: `http://localhost:${apiPort}`, changeOrigin: true },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          react: ['react', 'react-dom', 'react-router-dom'],
          charts: ['recharts'],
        },
      },
    },
  },
});
