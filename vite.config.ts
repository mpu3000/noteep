import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  root: 'web',
  plugins: [svelte()],
  // Licenses of the bundled libraries have to come with the app.
  build: { outDir: '../dist', emptyOutDir: true, license: { fileName: 'licenses.md' } },
  server: {
    fs: { allow: ['..'] },
    // The original Host has to stay, the server compares it with Origin.
    proxy: { '/api': { target: 'http://localhost:8091', changeOrigin: false } },
  },
  test: {
    root: '.',
    include: ['{server,shared,web}/**/*.test.ts'],
  },
})
