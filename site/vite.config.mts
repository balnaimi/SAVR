import { readFileSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

const packageJson = JSON.parse(
  readFileSync(fileURLToPath(new URL('../package.json', import.meta.url)), 'utf8')
) as { version: string }

function normalizeBase(value: string | undefined, fallback: string): string {
  const raw = value?.trim() || fallback
  const withLeadingSlash = raw.startsWith('/') ? raw : `/${raw}`
  return withLeadingSlash.endsWith('/') ? withLeadingSlash : `${withLeadingSlash}/`
}

function contentSecurityPolicy(): Plugin {
  return {
    name: 'savr-site-content-security-policy',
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
              "img-src 'self' data:",
              "font-src 'self'",
              "connect-src 'self'",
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
    root: fileURLToPath(new URL('.', import.meta.url)),
    base,
    define: {
      __APP_VERSION__: JSON.stringify(packageJson.version)
    },
    plugins: [react(), contentSecurityPolicy()],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url))
      }
    },
    build: {
      target: 'es2022',
      sourcemap: false,
      outDir: 'dist',
      emptyOutDir: true
    },
    server: {
      port: 4174
    }
  }
})
