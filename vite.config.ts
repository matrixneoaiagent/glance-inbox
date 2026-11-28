import { defineConfig } from 'vite'

// API proxy keeps the front end same-origin in dev, so the same fetch('/api')
// calls work in the WebView and in the browser fallback.
export default defineConfig({
  server: {
    host: true,
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8782',
        changeOrigin: false,
      },
    },
  },
  build: { target: 'esnext' },
})
