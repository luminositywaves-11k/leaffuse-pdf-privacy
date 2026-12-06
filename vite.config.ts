import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        injectRegister: null,
        includeAssets: ['icon.svg', 'apple-touch-icon.png', 'pwa-192x192.png', 'pwa-512x512.png', 'pwa-maskable-512x512.png'],
        manifest: {
          id: '/',
          name: 'LeafFuse PDF Pro',
          short_name: 'LeafFuse PDF',
          description: '100% offline PDF studio, 126-format book & document reader, OCR scanner, watermark studio, and AES-256 encrypted vault.',
          theme_color: '#1e3a8a',
          background_color: '#f8fafc',
          display: 'standalone',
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
          file_handlers: [
            {
              action: '/',
              accept: {
                'application/pdf': ['.pdf'],
                'image/heic': ['.heic', '.heics'],
                'image/heif': ['.heif', '.heifs', '.hif'],
                'image/gif': ['.gif'],
                'image/webp': ['.webp'],
                'image/svg+xml': ['.svg', '.svgz'],
                'image/jpeg': ['.jpg', '.jpeg'],
                'image/png': ['.png'],
                'application/rtf': ['.rtf'],
                'text/rtf': ['.rtf'],
                'application/vnd.apple.pages': ['.pages'],
                'application/vnd.apple.numbers': ['.numbers'],
                'application/vnd.apple.keynote': ['.key', '.keynote'],
                'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'],
                'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'],
                'application/vnd.openxmlformats-officedocument.presentationml.presentation': ['.pptx'],
              },
            },
          ],
        },
        workbox: {
          skipWaiting: true,
          clientsClaim: true,
          cleanupOutdatedCaches: true,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2,mjs}'],
          globIgnores: ['assets/aistudio/**', '**/*.zip'],
          navigateFallbackDenylist: [/\.zip$/, /\.mp4$/],
          maximumFileSizeToCacheInBytes: 12 * 1024 * 1024,
        },
        devOptions: {
          enabled: false,
          type: 'module',
        },
      }),
      // Strip crossorigin attribute in built HTML so Capacitor WKWebView custom schemes never block module loading
      {
        name: 'capacitor-strip-crossorigin',
        apply: 'build',
        transformIndexHtml(html: string) {
          return html.replace(/ crossorigin(?=[\s>])/g, '');
        },
      },
      // Copies src/assets into dist/, injects iOS 17 Iterator/ES2025 polyfill banner into pdf.worker.min.mjs & vendor-pdfjs.js, and strips dev fixtures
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
            fs.cpSync(srcAssets, distAssets, { recursive: true, force: true });
          }
          // Prepend iOS 15-17 Iterator & ES2025 polyfill directly to built pdf.worker.min.mjs and vendor-pdfjs.js chunks
          const builtAssetsDir = path.resolve(distDir, 'assets');
          const polyfillSrcPath = path.resolve(__dirname, 'src/utils/pdfPolyfills.ts');
          if (fs.existsSync(builtAssetsDir) && fs.existsSync(polyfillSrcPath)) {
            const polyfillFile = fs.readFileSync(polyfillSrcPath, 'utf8');
            const m = polyfillFile.match(/export const PDF_POLYFILL_SOURCE = `([\s\S]*?)`;/);
            if (m && m[1]) {
              const banner = m[1].replace(/\\\\/g, '\\').replace(/\\\$/g, '$').trim() + '\n';
              for (const fname of fs.readdirSync(builtAssetsDir)) {
                if (fname.startsWith('pdf.worker') || fname.startsWith('vendor-pdfjs')) {
                  const fpath = path.resolve(builtAssetsDir, fname);
                  const orig = fs.readFileSync(fpath, 'utf8');
                  if (!orig.includes('var IterCtor = function Iterator()')) {
                    fs.writeFileSync(fpath, banner + orig, 'utf8');
                  }
                }
              }
            }
          }
          // Strip local chat attachment test fixtures so they never ship in production dist/
          const devTestAssets = path.resolve(distDir, 'assets/aistudio');
          if (fs.existsSync(devTestAssets)) {
            fs.rmSync(devTestAssets, { recursive: true, force: true });
          }
        },
      },
      },
    ],
    build: {
      target: ['safari15', 'ios15', 'chrome95'],
      cssTarget: ['safari15', 'ios15', 'chrome95'],
      chunkSizeWarningLimit: 1200,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return undefined;
            if (id.includes('pdfjs-dist')) return 'vendor-pdfjs';
            if (id.includes('pdf-lib')) return 'vendor-pdflib';
            if (id.includes('xlsx')) return 'vendor-xlsx';
            if (id.includes('tesseract')) return 'vendor-tesseract';
            if (id.includes('jszip')) return 'vendor-jszip';
            if (id.includes('lucide-react')) return 'vendor-icons';
            return undefined;
          },
        },
      },
    },
    optimizeDeps: {
      exclude: ['pdfjs-dist'],
    },
    worker: {
      format: 'es' as const,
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
