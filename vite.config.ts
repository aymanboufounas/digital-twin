import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { existsSync } from 'node:fs';

export default defineConfig({
  base: './',
  plugins: [react()],
  define: {
    'import.meta.env.VITE_PROJECT_DOWNLOADS': JSON.stringify(
      process.env.TWIN_BUILD_OFFLINE !== '1' && existsSync('public/output/SmartFactory-Twin.zip')
        ? '1'
        : '0',
    ),
  },
  build: { chunkSizeWarningLimit: 1200 },
});
