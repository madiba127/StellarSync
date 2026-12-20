import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  root: resolve(__dirname, 'src/renderer'),
  base: './',
  build: {
    outDir: resolve(__dirname, 'dist/renderer'),
    emptyOutDir: true,
    target: 'chrome130',
    assetsInlineLimit: 0,
    rollupOptions: {
      input: {
        hud: resolve(__dirname, 'src/renderer/hud/index.html'),
        designer: resolve(__dirname, 'src/renderer/designer/index.html'),
      },
    },
  },
  test: { root: __dirname, include: ['test/**/*.test.ts'] },
} as never);
