import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  build: { outDir: 'dist/renderer' },
  oxc: { jsx: { runtime: 'automatic' } },
  server: { hmr: false },
})
