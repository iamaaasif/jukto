import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const src = (p: string) => fileURLToPath(new URL(`./packages/${p}/src/index.ts`, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@jukto/core': src('core'),
      '@jukto/pdf-lib': src('pdf-lib'),
      '@jukto/jspdf': src('jspdf'),
      '@jukto/pdfkit': src('pdfkit'),
      '@jukto/server': src('server'),
    },
  },
  test: {
    include: ['packages/*/test/**/*.test.ts', 'tests/**/*.test.ts'],
    maxWorkers: 3,
    testTimeout: 30_000,
    coverage: {
      provider: 'v8',
      include: ['packages/core/src/**/*.ts'],
      exclude: ['**/*.generated.ts', '**/index.ts', '**/types.ts', '**/*.wasm'],
      thresholds: {
        lines: 90,
        branches: 90,
        'packages/core/src/{pdf,subset}/**': { branches: 100 },
      },
    },
  },
});
