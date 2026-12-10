import { isBuiltin } from 'node:module'
import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'

export default defineConfig({
  publicDir: false,
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  build: {
    target: 'node20',
    outDir: 'dist/cli',
    emptyOutDir: true,
    lib: {
      entry: fileURLToPath(new URL('./src/cli/main.ts', import.meta.url)),
      formats: ['es'],
      fileName: () => 'fynx-cv.mjs',
    },
    rolldownOptions: {
      external: isBuiltin,
      output: { banner: '#!/usr/bin/env node' },
    },
  },
})
