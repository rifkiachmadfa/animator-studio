import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Package files are fetched and hash checked, so keep each one a real file.
  build: { assetsInlineLimit: 0 },
});
