import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { loadSafeEnv } from './vite.shared.ts'

// Citizen app (http://localhost:5173). The officials' admin app has its own config: vite.admin.config.ts.

export default defineConfig(({ mode }) => {
  const env = loadSafeEnv(mode, process.cwd())

  return {
  server: { port: 5173, strictPort: true },
  preview: { port: 5173, strictPort: true },
  plugins: [
    react(),
    {
      // Open the connection to Supabase while the JavaScript is still downloading.
      name: 'preconnect-supabase',
      transformIndexHtml: () =>
        env.VITE_SUPABASE_URL
          ? [{ tag: 'link', attrs: { rel: 'preconnect', href: new URL(env.VITE_SUPABASE_URL).origin, crossorigin: '' }, injectTo: 'head' }]
          : [],
    },
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'Pothole Reporter – Bengaluru',
        short_name: 'Potholes',
        description: 'Photograph a pothole, rate its severity and find who is responsible for the road.',
        theme_color: '#ffffff',
        background_color: '#ffffff',
        display: 'standalone',
        start_url: '/',
        icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }],
      },
      workbox: {
        // Precache only the small app shell (~300 KB) so installing the service worker
        // doesn't compete with the first visit. The 15 MB WebAssembly runtime and 13 MB
        // model are cached the first time the camera uses them (runtime caching below).
        globPatterns: ['**/*.{js,css,html,svg,mjs}'],
        runtimeCaching: [
          {
            urlPattern: ({ url }) => /\.(onnx|wasm)$/.test(url.pathname),
            handler: 'CacheFirst',
            options: { cacheName: 'detector', expiration: { maxEntries: 4 }, cacheableResponse: { statuses: [200] } },
          },
          {
            urlPattern: ({ url }) => url.pathname.startsWith('/data/') || url.pathname.startsWith('/samples/'),
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'app-data', expiration: { maxEntries: 20 } },
          },
          {
            // Map tiles: instant on repeat visits, refreshed in the background.
            urlPattern: ({ url }) => url.hostname === 'tile.openstreetmap.org',
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'map-tiles',
              expiration: { maxEntries: 600, maxAgeSeconds: 14 * 86400 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            // Fonts are bundled with hashed names, so they can be cached forever.
            urlPattern: ({ request }) => request.destination === 'font',
            handler: 'CacheFirst',
            options: { cacheName: 'fonts', expiration: { maxEntries: 12 }, cacheableResponse: { statuses: [200] } },
          },
          {
            // Pothole photos never change once uploaded (each has a unique file name).
            urlPattern: ({ url }) => url.pathname.includes('/storage/v1/object/public/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'photos',
              expiration: { maxEntries: 300, maxAgeSeconds: 30 * 86400 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
  // onnxruntime-web ships its own worker/wasm loader; don't pre-bundle it.
  optimizeDeps: { exclude: ['onnxruntime-web'] },
  }
})
