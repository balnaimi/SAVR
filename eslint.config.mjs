import js from '@eslint/js'
import tseslint from 'typescript-eslint'
import eslintConfigPrettier from 'eslint-config-prettier'
import globals from 'globals'

export default tseslint.config(
  {
    ignores: [
      'out/**',
      'dist/**',
      'release/**',
      'node_modules/**',
      'coverage/**',
      'site/dist/**',
      'playwright-report/**',
      'test-results/**',
      'build/**',
      'licenses/**',
      '.cache/**',
      // Local-only reference checkouts, scratch space and CI simulations.
      '.reference/**',
      '.scratch/**',
      '.ci-sim/**',
      'vendor/**'
    ]
  },
  {
    files: ['**/*.mjs', '**/*.cjs'],
    languageOptions: { globals: globals.node }
  },
  {
    files: ['site/public/sw.js'],
    languageOptions: { globals: globals.serviceworker }
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  eslintConfigPrettier
)
