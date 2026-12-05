import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  base: './',
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: false,
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
    strictPort: false,
  },
  build: {
    rollupOptions: {
      input: {
        garage: fileURLToPath(new URL('./index.html', import.meta.url)),
        spa: fileURLToPath(new URL('./spa.html', import.meta.url)),
      },
    },
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false,
  },
});
