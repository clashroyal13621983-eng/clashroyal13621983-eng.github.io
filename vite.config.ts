import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(() => {
  return {
    base: '/',
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        injectRegister: false,
        includeAssets: [
          'favicon.png',
          'apple-touch-icon.png',
          'pwa-192x192.png',
        ],
        manifest: {
          id: '/',
          name: 'mrfifa — مدیریت گیم نت',
          short_name: 'mrfifa',
          description:
            'سیستم مدیریت گیم نت mrfifa با کنترل 4 دستگاه، زمان‌بندی دقیق، پوز کارت، بدهکاران شمسی و گزارش‌گیری روزانه و ماهانه',
          theme_color: '#080d14',
          background_color: '#080d14',
          display: 'standalone',
          orientation: 'any',
          dir: 'rtl',
          lang: 'fa',
          start_url: '/',
          scope: '/',
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          cleanupOutdatedCaches: true,
          maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,png,svg,woff2}'],
          globIgnores: [
            '**/favicon.ico',
            '**/pwa-512x512.png',
            '**/pwa-maskable-512x512.png',
            'src/assets/**',
            '**/xlsx*.js',
            '**/jspdf*.js',
            '**/html2canvas*.js',
            '**/canvg*.js',
            '**/purify*.js',
            '**/recharts*.js',
            '**/ReportsPanel*.js',
          ],
          runtimeCaching: [
            {
              urlPattern: ({ sameOrigin, request }) =>
                sameOrigin && request.destination === 'image',
              handler: 'CacheFirst',
              options: {
                cacheName: 'mrfifa-images-cache',
                expiration: {
                  maxEntries: 40,
                  maxAgeSeconds: 60 * 60 * 24 * 60,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: ({ sameOrigin, url, request }) =>
                sameOrigin &&
                request.destination === 'script' &&
                url.pathname.startsWith('/assets/'),
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'mrfifa-lazy-chunks-cache',
                expiration: {
                  maxEntries: 40,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 15,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 30,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: true,
          type: 'module',
        },
      }),
      // Ensures /registerSW.js always resolves as JavaScript in dev mode even when HMR is disabled.
      {
        name: 'serve-dev-register-sw',
        configureServer(server) {
          server.middlewares.use((req, res, next) => {
            const urlPath = (req.url || '').split('?')[0];
            if (urlPath === '/registerSW.js') {
              res.statusCode = 200;
              res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
              res.setHeader('Cache-Control', 'no-cache');
              res.end(
                "if ('serviceWorker' in navigator) { navigator.serviceWorker.register('/dev-sw.js?dev-sw', { scope: '/', type: 'classic' }).catch(function () {}); }\n",
              );
              return;
            }
            next();
          });
        },
      },
      // Vite 8 still serves /@vite/client when HMR is disabled and resolves connect() after the
      // fallback WebSocket fails, leaving `ws` undefined so subsequent `ws.send(...)` throws.
      {
        name: 'guard-vite-client-when-hmr-disabled',
        apply: 'serve',
        enforce: 'post',
        transform(code, id) {
          if (process.env.DISABLE_HMR !== 'true') return null;
          const cleanId = id.split('?')[0].replace(/\\/g, '/');
          if (
            !cleanId.endsWith('/vite/dist/client/client.mjs') &&
            !cleanId.endsWith('/vite/dist/client/bundledDevClient.mjs')
          ) {
            return null;
          }
          const patched = code
            .replace(
              'ws.send(JSON.stringify(data));',
              'if (ws && ws.readyState === 1) ws.send(JSON.stringify(data));',
            )
            .replace(
              'async connect(handlers) {',
              'async connect(handlers) {\n\t\t\treturn;',
            );
          return patched !== code ? { code: patched, map: null } : null;
        },
      },
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    build: {
      rollupOptions: {
        output: {
          manualChunks(id: string) {
            if (!id.includes('node_modules')) return undefined;
            if (id.includes('/node_modules/xlsx/')) return 'xlsx';
            if (id.includes('/node_modules/jspdf/')) return 'jspdf';
            if (id.includes('/node_modules/html2canvas/')) return 'html2canvas';
            if (id.includes('/node_modules/canvg/')) return 'canvg';
            if (id.includes('/node_modules/dompurify/')) return 'purify';
            if (id.includes('/node_modules/recharts/') || id.includes('/node_modules/d3-')) {
              return 'recharts';
            }
            if (id.includes('/node_modules/firebase/') || id.includes('/node_modules/@firebase/')) {
              return 'firebase';
            }
            if (id.includes('/node_modules/motion/') || id.includes('/node_modules/framer-motion/')) {
              return 'motion';
            }
            if (id.includes('/node_modules/lucide-react/')) return 'icons';
            if (id.includes('/node_modules/react/') || id.includes('/node_modules/react-dom/')) {
              return 'react-vendor';
            }
            return undefined;
          },
        },
      },
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
