/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { APP } from './app/brand';

export default defineConfig({
  base: './',
  build: { target: 'es2022', sourcemap: true },
  worker: { format: 'es' },
  test: { include: ['tests/**/*.test.ts', 'worker/test/**/*.test.ts'], environment: 'node' },
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg'],
      manifest: {
        name: APP.name,
        short_name: APP.short,
        description: APP.description,
        lang: 'es-MX',
        theme_color: '#7a2a3a',
        background_color: '#fbfcfe',
        display: 'standalone',
        start_url: './',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        globIgnores: ['**/opendyslexic-*', '**/KaTeX_*-*.woff2'],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        runtimeCaching: [
          { urlPattern: /content\/.*\.json$/, handler: 'StaleWhileRevalidate', options: { cacheName: 'contenido' } },
          { urlPattern: /\.woff2$/, handler: 'CacheFirst', options: { cacheName: 'fuentes', expiration: { maxEntries: 60, maxAgeSeconds: 31536000 } } },
        ],
      },
    }),
  ],
});
