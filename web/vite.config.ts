import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig(({ mode }) => {
  // Every VITE_ variable is copied into the public JavaScript. Refuse to build with a
  // Supabase secret key (it bypasses all row-level security).
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const leaked = Object.entries(env).filter(([, v]) => /^sb_secret_|service_role/.test(v)).map(([k]) => k)
  if (leaked.length) {
    throw new Error(
      `${leaked.join(', ')} holds a Supabase SECRET key. Use the publishable key (sb_publishable_…) ` +
        'and roll the secret key in Supabase → Project Settings → API Keys.',
    )
  }

  return {
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'Pothole Reporter – Bengaluru',
        short_name: 'Potholes',
        description: 'Photograph a pothole, rate its severity and find who is responsible for the road.',
        theme_color: '#1d4ed8',
        background_color: '#ffffff',
        display: 'standalone',
        start_url: '/',
        icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }],
      },
      workbox: {
        // Cache the app, the WebAssembly runtime and the 13 MB model so detection works offline.
        globPatterns: ['**/*.{js,css,html,svg,wasm,mjs,onnx}'],
        maximumFileSizeToCacheInBytes: 30 * 1024 * 1024,
      },
    }),
  ],
  // onnxruntime-web ships its own worker/wasm loader; don't pre-bundle it.
  optimizeDeps: { exclude: ['onnxruntime-web'] },
  }
})
