import { defineConfig } from 'tsup';
import { library } from '../../tools/tsup.ts';

export default defineConfig({
  ...library,
  entry: ['src/index.ts', 'src/cli.ts'],
  format: ['esm'],
  platform: 'node',
  target: 'node20',
  splitting: true,
});
