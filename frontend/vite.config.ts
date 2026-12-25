import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  const apiProxy = {
    '/api/health': 'http://127.0.0.1:8000',
    '/api/auth': 'http://127.0.0.1:8000',
    '/api/admin': 'http://127.0.0.1:8000',
    '/api/super-admin': 'http://127.0.0.1:8000',
    '/api/research': 'http://127.0.0.1:8000',
    '/api/hospitals': 'http://127.0.0.1:8000',
    '/api/resources': 'http://127.0.0.1:8000',
    '/api/files': 'http://127.0.0.1:8000',
    '/api/parse-document': 'http://127.0.0.1:8000',
    '/api/translate': 'http://127.0.0.1:8000',
    '/api/chat': 'http://127.0.0.1:8000',
    '/api/bootstrap': 'http://127.0.0.1:8000',
    '/api/patients': 'http://127.0.0.1:8000',
    '/api/appointments': 'http://127.0.0.1:8000',
  };
  return {
    plugins: [
      react(),
      tailwindcss(),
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
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      proxy: apiProxy,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
    preview: {
      proxy: apiProxy,
    },
  };
});
