import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

const packageJson = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string }

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': resolve('site/src')
    }
  },
  define: {
    __APP_VERSION__: JSON.stringify(packageJson.version)
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.{ts,tsx}'],
    globals: true,
    setupFiles: ['tests/setup.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/main/**/*.ts', 'src/renderer/src/**/*.{ts,tsx}', 'site/src/**/*.{ts,tsx}'],
      exclude: [
        'src/main/index.ts',
        'src/main/ipc.ts',
        'src/renderer/src/main.tsx',
        'src/renderer/src/i18n.ts',
        'src/renderer/src/icons.tsx',
        '**/*.d.ts'
      ],
      reporter: ['text', 'html'],
      reportsDirectory: 'coverage'
    }
  }
})
