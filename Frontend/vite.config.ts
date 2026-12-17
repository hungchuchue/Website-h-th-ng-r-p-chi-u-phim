import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { defineConfig, loadEnv } from 'vite';
import defaults from '../Backend/src/config/server-defaults.json';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const backendFile = new URL('../Backend/.env', import.meta.url);
  const backend = existsSync(backendFile) ? parseEnv(readFileSync(backendFile, 'utf8')) : {};
  const port = process.env.CINEMA_DEV_PORT || backend.CINEMA_DEV_PORT || process.env.PORT || backend.PORT || defaults.port;
  return {
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    open: '/cinema',
    proxy: {
      '/__cinema_api': {
        target: (env.VITE_CINEMA_API_BASE_URL || `http://127.0.0.1:${port}`).replace(/\/api\/v1\/?$/, '').replace(/\/$/, ''),
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/__cinema_api/, ''),
        configure: (proxy) => {
          // Vite installs its logger after this listener and keeps logging the failure.
          // End only this Cinema response before its default empty HTTP 500 fallback.
          proxy.on('error', (_error, _request, response) => {
            if ('writeHead' in response && !response.headersSent && !response.writableEnded && !response.destroyed) {
              response.writeHead(503, {
                'Content-Type': 'application/json; charset=utf-8',
                'Cache-Control': 'no-store',
                'X-Cinema-Proxy-Error': 'upstream-unavailable',
              });
              response.end(JSON.stringify({ code: 503, message: 'Cinema backend connection is unavailable.', data: null }));
            }
          });
        },
      },
    },
  },
  };
});
