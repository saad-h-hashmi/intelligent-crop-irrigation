import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// `npm run dev`        -> http://localhost:5173, talks to the Django backend (VITE_API_URL)
// `npm run build`      -> dist/ for a real server
// `npm run build:demo` -> dist-demo/, a self-contained preview with sample data and no backend
export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss()],
  base: mode === 'demo' ? './' : '/',
  server: { port: 5173 },
  // Look for packages only from the real start page, not from built copies such as dist-demo/.
  optimizeDeps: { entries: ['index.html'] },
  build: {
    outDir: mode === 'demo' ? 'dist-demo' : 'dist',
    chunkSizeWarningLimit: 1600,
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three', '@react-three/fiber', '@react-three/drei'],
          charts: ['recharts'],
          motion: ['framer-motion'],
        },
      },
    },
  },
}))
