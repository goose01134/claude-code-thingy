import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// The production build is a single self-contained HTML file: it can be hosted
// anywhere, or simply opened from disk, with no server and no extra requests.
export default defineConfig({
  base: './',
  plugins: [viteSingleFile({ removeViteModuleLoader: true })],
  build: {
    target: 'es2022',
    assetsInlineLimit: 100_000_000,
    chunkSizeWarningLimit: 8000,
    cssCodeSplit: false,
  },
  server: { host: true, port: 5173 },
  test: {
    include: ['tests/**/*.test.ts'],
    testTimeout: 60_000,
  },
} as never);
