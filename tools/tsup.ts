import type { Options } from 'tsup';

/** The build every package shares: one ESM and one CommonJS file. */
export const library: Options = {
  entry: ['src/index.ts'],
  format: ['esm', 'cjs'],
  target: 'es2022',
  platform: 'neutral',
  clean: true,
  shims: true,
  splitting: false,
};
