import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  plugins: [react()],
  resolve: {
    alias: {
      '@qc/shared': fileURLToPath(new URL('../shared/src/index.ts', import.meta.url)),
      '@qc/ui': fileURLToPath(new URL('../ui/index.ts', import.meta.url)),
    },
  },
  server: { port: 1420, strictPort: true },
  clearScreen: false,
})
