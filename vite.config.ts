import { svelte } from '@sveltejs/vite-plugin-svelte'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { brotliCompressSync, constants, gzipSync } from 'node:zlib'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

const PUBLIC_DIR = 'web/public'
const OUT_DIR = 'dist'
const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string }

/** Tells the service worker which files belong to this version of the app. */
const appFiles = (): Plugin => ({
  name: 'app-files',
  generateBundle: {
    order: 'post',
    handler(_options, bundle) {
      const worker = bundle['sw.js']
      if (worker?.type !== 'chunk') throw new Error('The service worker is missing')
      if (worker.imports.length > 0) throw new Error('The service worker has to be a single file')
      const hash = createHash('sha256')
      const files = ['/']
      for (const name of Object.keys(bundle).sort()) {
        const file = bundle[name]!
        hash.update(name).update(file.type === 'chunk' ? file.code : file.source)
        if (name.startsWith('assets/')) files.push(`/${name}`)
      }
      for (const name of readdirSync(PUBLIC_DIR).sort()) {
        hash.update(name).update(readFileSync(`${PUBLIC_DIR}/${name}`))
        files.push(`/${name}`)
      }
      worker.code = worker.code
        .replaceAll('APP_FILES', () => JSON.stringify(files))
        .replaceAll('APP_VERSION', () => JSON.stringify(hash.digest('hex').slice(0, 16)))
      if (/APP_(FILES|VERSION)/.test(worker.code)) throw new Error('Unexpected service worker code')
    },
  },
})

/**
 * The window that adds the app to the home screen of iOS 27 cannot download the icon and shows only a
 * letter. An icon written in the page works, together with a PNG for the tab instead of an SVG. The
 * file stays for older versions, they look for it at this address.
 */
const homeScreenIcon = (): Plugin => ({
  name: 'home-screen-icon',
  transformIndexHtml(html) {
    const name = 'apple-touch-icon.png'
    const data = readFileSync(`${PUBLIC_DIR}/${name}`, 'base64')
    if (!html.includes(`"/${name}"`)) throw new Error('The page has no icon for the home screen')
    return html.replace(`"/${name}"`, `"data:image/png;base64,${data}"`)
  },
})

/** The server sends these instead of compressing the same files again and again. */
const compressed = (): Plugin => ({
  name: 'compressed',
  apply: 'build',
  closeBundle() {
    for (const name of readdirSync(OUT_DIR, { recursive: true, encoding: 'utf8' })) {
      if (!/\.(js|css|html|svg|md)$/.test(name)) continue
      const path = join(OUT_DIR, name)
      const data = readFileSync(path)
      // Browsers accept Brotli only over HTTPS.
      const options = { params: { [constants.BROTLI_PARAM_SIZE_HINT]: data.length } }
      writeFileSync(`${path}.br`, brotliCompressSync(data, options))
      writeFileSync(`${path}.gz`, gzipSync(data, { level: 9 }))
    }
  },
})

export default defineConfig({
  root: 'web',
  plugins: [svelte(), homeScreenIcon(), appFiles(), compressed()],
  define: {
    NOTEEP_VERSION: JSON.stringify(version),
    NOTEEP_BUILD_TIME: JSON.stringify(new Date().toISOString()),
  },
  build: {
    outDir: `../${OUT_DIR}`,
    emptyOutDir: true,
    // Licenses of the bundled libraries have to come with the app.
    license: { fileName: 'licenses.md' },
    rollupOptions: {
      input: { index: 'web/index.html', sw: 'web/src/service-worker.ts' },
      output: {
        entryFileNames: ({ name }) => (name === 'sw' ? 'sw.js' : 'assets/[name]-[hash].js'),
      },
    },
  },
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
