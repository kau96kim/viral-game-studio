import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  base: './',
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      includeAssets: ['icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'],
      workbox: {
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        navigateFallback: null,
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        globPatterns: ['**/*.{js,css,html,ico,png,wav,svg,webmanifest}']
      },
      manifest: {
        name: 'VIRAL GAME STUDIO',
        short_name: 'GAME STUDIO',
        description: 'Instant iPhone, iPad & Desktop Viral HTML5 Arcade Factory',
        theme_color: '#050816',
        background_color: '#050816',
        display: 'standalone',
        orientation: 'portrait',
        start_url: './',
        scope: './',
        icons: [
          {
            src: 'icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any maskable'
          },
          {
            src: 'icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable'
          }
        ]
      }
    }),
    {
      name: 'fix-subpage-pwa-paths',
      enforce: 'post',
      transformIndexHtml: {
        order: 'post',
        handler(html, ctx) {
          const normalized = (ctx.filename || '').replace(/\\/g, '/');
          const isSubpage =
            normalized.endsWith('/pulse-hero/index.html') ||
            normalized.endsWith('/pixel-beat-10/index.html') ||
            normalized.endsWith('/neon-merge/index.html');
          const swPath = isSubpage ? '../sw.js' : './sw.js';
          const scopePath = isSubpage ? '../' : './';
          const swScript = `<script id="vgs-register-sw">if('serviceWorker'in navigator){window.addEventListener('load',function(){navigator.serviceWorker.register('${swPath}',{scope:'${scopePath}'}).catch(function(){});});}</script>`;
          let out = isSubpage
            ? html.replace('href="./manifest.webmanifest"', 'href="../manifest.webmanifest"')
            : html;
          out = out.replace('</head>', `${swScript}</head>`);
          return out;
        }
      }
    }
  ],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    chunkSizeWarningLimit: 1800,
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        pulseHero: resolve(__dirname, 'pulse-hero/index.html'),
        pixelBeat10: resolve(__dirname, 'pixel-beat-10/index.html'),
        neonMerge: resolve(__dirname, 'neon-merge/index.html')
      },
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/phaser')) return 'vendor-phaser';
          if (id.includes('node_modules/tone')) return 'vendor-tone';
          if (id.includes('node_modules/three')) return 'vendor-three';
          if (
            id.includes('node_modules/gsap') ||
            id.includes('node_modules/howler') ||
            id.includes('node_modules/matter-js')
          ) {
            return 'vendor-engine';
          }
          return undefined;
        }
      }
    }
  }
});
