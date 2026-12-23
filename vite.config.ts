import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  root: 'web',
  plugins: [svelte()],
  build: { outDir: '../dist', emptyOutDir: true },
  server: {
    fs: { allow: ['..'] },
    proxy: { '/api': 'http://localhost:8090' },
  },
  test: {
    root: '.',
    include: ['{server,shared,web}/**/*.test.ts'],
  },
})
