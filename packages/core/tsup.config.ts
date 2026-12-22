import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { defineConfig } from 'tsup';
import { library } from '../../tools/tsup.ts';

export default defineConfig({
  ...library,
  // Bundled, so that installing Jukto installs nothing else.
  noExternal: ['bidi-js', 'linebreak'],
  esbuildPlugins: [
    {
      // The base64 binaries stay in ES modules of their own, loaded only for
      // `wasm: 'inline'`. The CommonJS build uses the same files: `import()`
      // cannot see the named exports of a CommonJS module there.
      name: 'inline-wasm',
      setup(build) {
        build.onResolve({ filter: /inline-\w+\.generated\.ts$/ }, ({ path }) => ({
          path: `./${/inline-\w+/.exec(path)?.[0]}.js`,
          external: true,
        }));
      },
    },
  ],
  onSuccess: async () => {
    for (const name of ['harfbuzz.wasm', 'harfbuzz-subset.wasm']) copyFileSync(`src/wasm/${name}`, `dist/${name}`);
    for (const name of ['inline-shape', 'inline-subset']) {
      const source = readFileSync(`src/wasm/${name}.generated.ts`, 'utf8');
      writeFileSync(`dist/${name}.js`, source.replace(': string', ''));
    }
  },
});
