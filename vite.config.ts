import { readFileSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { fileURLToPath, URL } from 'node:url'

const packageJson = JSON.parse(
  readFileSync(fileURLToPath(new URL('./package.json', import.meta.url)), 'utf8')
) as { version: string }

function normalizeBase(value: string | undefined, fallback: string): string {
  const raw = value?.trim() || fallback
  const withLeadingSlash = raw.startsWith('/') ? raw : `/${raw}`
  return withLeadingSlash.endsWith('/') ? withLeadingSlash : `${withLeadingSlash}/`
}

function contentSecurityPolicy(): Plugin {
  return {
    name: 'savr-content-security-policy',
    apply: 'build',
    transformIndexHtml() {
      return [
        {
          tag: 'meta',
          attrs: {
            'http-equiv': 'Content-Security-Policy',
            content: [
              "default-src 'self'",
              "script-src 'self'",
              "style-src 'self' 'unsafe-inline'",
              "img-src 'self' data: blob:",
              "font-src 'self'",
              "connect-src 'self'",
              "worker-src 'self' blob:",
              "manifest-src 'self'",
              "object-src 'none'",
              "base-uri 'self'",
              "form-action 'self'"
            ].join('; ')
          },
          injectTo: 'head-prepend'
        }
      ]
    }
  }
}

export default defineConfig(({ command, mode }) => {
  const productionBase = normalizeBase(process.env.BASE_PATH, '/SAVR/')
  const base = command === 'serve' && mode === 'development' ? '/' : productionBase

  return {
    base,
    define: {
      __APP_VERSION__: JSON.stringify(packageJson.version)
    },
    plugins: [
      react(),
      VitePWA({
        registerType: 'autoUpdate',
        injectRegister: null,
        includeAssets: [
          'favicon.svg',
          'apple-touch-icon.png',
          'og-image.png',
          'robots.txt',
          '.nojekyll'
        ],
        manifest: {
          id: './',
          name: 'SAVR - Store. Verify. Restore.',
          short_name: 'SAVR',
          description:
            'Private, local-first backups that stay in your folder. Store, verify, and restore with confidence.',
          lang: 'en',
          dir: 'ltr',
          start_url: './',
          scope: './',
          display: 'standalone',
          orientation: 'any',
          background_color: '#f6f4ee',
          theme_color: '#103d31',
          categories: ['productivity', 'utilities'],
          icons: [
            {
              src: 'icons/icon-192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any'
            },
            {
              src: 'icons/icon-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any'
            },
            {
              src: 'icons/icon-maskable-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable'
            }
          ],
          shortcuts: [
            {
              name: 'Open SAVR',
              short_name: 'Open',
              url: './',
              icons: [{ src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' }]
            }
          ]
        },
        workbox: {
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: true,
          navigateFallback: 'index.html',
          globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest,woff2}'],
          maximumFileSizeToCacheInBytes: 6 * 1024 * 1024
        }
      }),
      contentSecurityPolicy()
    ],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url))
      }
    },
    build: {
      target: 'es2022',
      sourcemap: false
    },
    server: {
      port: 5173
    }
  }
})
