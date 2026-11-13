import { resolve } from 'node:path'
import { defineConfig } from 'electron-vite'
import type { Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

/**
 * Production CSP.
 *
 * The dev server needs a websocket for HMR; a shipped build must not be able to reach anything off
 * this machine, so `connect-src` is reduced to 'self'.
 *
 * `script-src` keeps 'unsafe-inline': packaged builds load over `file://`, whose origin is opaque, so
 * `'self'` does not cover the bundled scripts and a stricter value leaves the window blank. Verified
 * by the self-test, which fails loudly on that change rather than shipping a dead application.
 */
function strictCspPlugin(): Plugin {
  return {
    name: 'factooooo-strict-csp',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace("connect-src 'self' ws: wss: http://localhost:*", "connect-src 'self'")
    }
  }
}

export default defineConfig({
  main: {
    build: {
      rollupOptions: {
        input: { index: resolve(__dirname, 'src/main/index.ts') }
      }
    }
  },
  preload: {
    build: {
      rollupOptions: {
        input: { index: resolve(__dirname, 'src/preload/index.ts') }
      }
    }
  },
  renderer: {
    root: resolve(__dirname, 'src/renderer'),
    resolve: {
      alias: {
        '@': resolve(__dirname, 'src/renderer/src'),
        '@shared': resolve(__dirname, 'src/shared')
      }
    },
    plugins: [react(), tailwindcss(), strictCspPlugin()],
    build: {
      rollupOptions: {
        input: { index: resolve(__dirname, 'src/renderer/index.html') }
      }
    }
  }
})
