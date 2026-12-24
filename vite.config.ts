import { configDefaults, defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'
import { buildLabel } from './scripts/stamp.ts'

export default defineConfig({
  base: './',
  define: { __BK_LABEL__: JSON.stringify(buildLabel()) },
  // Archived prototypes and independent node:test consumers are not part of this test suite.
  test: { exclude: [...configDefaults.exclude, 'artifacts/**', 'releases/**'] },
  plugins: [react()],
  build: {
    target: 'es2020',
    rollupOptions: {
      input: { editor: resolve('index.html'), playground: resolve('play.html') },
    },
  },
  server: { fs: { deny: ['.env', '.env.*', '*.pem', '**/.git/**'] } },
})
