// Admin app for officials: a separate site on http://localhost:3001.
// Same project and node_modules as the citizen app, so both share one copy of the data
// layer, map and design (src/lib, src/components, src/*.css). Its own code is in admin/.
import { fileURLToPath } from 'node:url'
import { rmSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { loadSafeEnv } from './vite.shared.ts'

const webDir = fileURLToPath(new URL('.', import.meta.url))
const outDir = fileURLToPath(new URL('./dist-admin', import.meta.url))

export default defineConfig(({ mode }) => {
  loadSafeEnv(mode, webDir)
  return {
    root: 'admin', // admin/index.html is this app's page
    envDir: webDir, // same .env as the citizen app (Supabase URL + publishable key)
    // Shared static files: favicon, ward map, demo photos.
    publicDir: fileURLToPath(new URL('./public', import.meta.url)),
    server: { port: 3001, strictPort: true, fs: { allow: [webDir] } },
    preview: { port: 3001, strictPort: true },
    build: { outDir, emptyOutDir: true },
    plugins: [
      react(),
      {
        // The admin app never runs the pothole detector: drop the 13 MB model from its build.
        name: 'drop-detector-model',
        apply: 'build',
        closeBundle: () => rmSync(`${outDir}/model`, { recursive: true, force: true }),
      },
    ],
  }
})
