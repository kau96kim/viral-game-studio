import { defineConfig } from 'vite';
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        pulseHero: resolve(__dirname, 'pulse-hero/index.html'),
        pixelBeat10: resolve(__dirname, 'pixel-beat-10/index.html')
      }
    }
  }
});
