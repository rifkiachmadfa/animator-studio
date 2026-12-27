import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // The local API (apps/api). Also used by `vite preview`.
  server: { proxy: { '/v1': { target: 'http://127.0.0.1:4000', changeOrigin: true } } },
  // Package files are fetched and hash checked, so keep each one a real file.
  build: { assetsInlineLimit: 0 },
});
