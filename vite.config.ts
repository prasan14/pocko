import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig(({ mode }) => {
  const { VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: key } = loadEnv(mode, process.cwd(), 'VITE_')
  if (Boolean(url?.trim()) !== Boolean(key?.trim())) {
    throw new Error('Configure both the Supabase URL and publishable key, or leave both blank for demo mode.')
  }
  if (key?.trim() && !isPublishable(key.trim())) {
    throw new Error('Use a Supabase publishable key or legacy anon key. Private keys belong on the server.')
  }

  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        strategies: 'injectManifest',
        srcDir: 'src',
        filename: 'sw.ts',
        registerType: 'autoUpdate',
        includeAssets: ['pocko.svg', 'pocko-apple.png', 'milo/*.svg'],
        injectManifest: { globPatterns: ['**/*.{js,css,html,png,svg,woff2}'] },
        manifest: {
          id: '/',
          name: 'Pocko — Your money companion',
          short_name: 'Pocko',
          description: 'Little steps. Bigger savings.',
          lang: 'en-IN',
          display: 'standalone',
          start_url: '/',
          scope: '/',
          theme_color: '#F5F5F5',
          background_color: '#F5F5F5',
          icons: [
            { src: '/pocko-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: '/pocko-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
            { src: '/pocko-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
      }),
    ],
    build: {
      rollupOptions: {
        output: {
          manualChunks(moduleId) {
            if (url?.trim() && /\/node_modules\/@supabase\//.test(moduleId)) return 'supabase'
            if (/\/node_modules\/(recharts|victory-vendor|d3-[^/]+|react-redux|redux|@reduxjs|immer)\//.test(moduleId)) return 'charts'
            if (/\/node_modules\/(motion|framer-motion|motion-dom|motion-utils)\//.test(moduleId)) return 'motion'
            if (/\/node_modules\/(react|react-dom|react-is|scheduler)\//.test(moduleId)) return 'react'
          },
        },
      },
    },
    server: { strictPort: true },
    preview: { strictPort: true },
  }
})

function isPublishable(key: string): boolean {
  if (key.startsWith('sb_publishable_')) return true
  try {
    const parts = key.split('.')
    return parts.length === 3 && JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')).role === 'anon'
  } catch {
    return false
  }
}
