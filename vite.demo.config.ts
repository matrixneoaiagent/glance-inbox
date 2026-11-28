import { defineConfig } from 'vite'
import { existsSync, renameSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('.', import.meta.url))

// Separate static build for judges: docs/demo/index.html + assets with
// relative URLs, so it works at https://<user>.github.io/<repo>/demo/ without
// a server, a token or any runtime dependency.
export default defineConfig({
  base: './',
  build: {
    target: 'esnext',
    outDir: resolve(root, 'docs/demo'),
    emptyOutDir: true,
    modulePreload: { polyfill: false },
    rollupOptions: {
      input: resolve(root, 'demo.html'),
    },
  },
  plugins: [
    {
      name: 'rename-demo-entry',
      closeBundle() {
        const from = resolve(root, 'docs/demo/demo.html')
        const to = resolve(root, 'docs/demo/index.html')
        if (existsSync(from)) renameSync(from, to)
      },
    },
  ],
})
