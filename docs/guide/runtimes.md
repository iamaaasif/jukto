# Browsers, Workers, Next.js

Jukto needs two WebAssembly files, which are in `@jukto/core`:

- `harfbuzz.wasm` shapes text. It is loaded by `createJukto()`.
- `harfbuzz-subset.wasm` makes fonts smaller. It is loaded when the first
  document is finished, or by `await jukto.preload()`.

Node, Bun and Deno find them by themselves.

## Bundlers

Vite and webpack 5 find them too, because the code uses
`new URL('./harfbuzz.wasm', import.meta.url)`. In Vite's development server,
leave Jukto out of the pre-bundling:

<!-- snippet: config -->

```js
// vite.config.js
export default {
  optimizeDeps: { exclude: ['@jukto/core', '@jukto/jspdf', '@jukto/pdf-lib'] },
};
```

For any other setup, copy both files to your site and say where they are:

<!-- snippet: browser -->

```js
const jukto = await createJukto({
  wasm: '/assets/harfbuzz.wasm',
  subsetWasm: '/assets/harfbuzz-subset.wasm',
});
```

If you cannot serve extra files at all, `wasm: 'inline'` uses a copy inside
the JavaScript. It is a third larger and works in ES modules only.

## Content Security Policy

Compiling WebAssembly needs `'wasm-unsafe-eval'` in `script-src`. Jukto does
not need `'unsafe-eval'`.

## Next.js

Use Jukto in route handlers or server actions that run on Node.js. Keep it out
of the server bundle and tell Next.js to deploy your fonts:

<!-- snippet: config -->

```js
// next.config.mjs
export default {
  serverExternalPackages: ['@jukto/core'],
  outputFileTracingIncludes: { '/receipt': ['./fonts/*'] },
};
```

[examples/nextjs-receipt](https://github.com/iamaaasif/jukto/tree/main/examples/nextjs-receipt)
is a complete one.

## Cloudflare Workers

Workers cannot compile WebAssembly while they run. Import the files as
modules:

<!-- snippet: worker -->

```js
import { createJukto } from '@jukto/core';
import wasm from '@jukto/core/harfbuzz.wasm';
import subsetWasm from '@jukto/core/harfbuzz-subset.wasm';

const jukto = await createJukto({ wasm, subsetWasm });
```

[examples/cloudflare-worker](https://github.com/iamaaasif/jukto/tree/main/examples/cloudflare-worker)
also shows how to import a font.

## Deno

<!-- snippet: deno -->

```js
import { createJukto } from 'npm:@jukto/core';

const jukto = await createJukto();
jukto.registerFont('Bangla', await Deno.readFile('NotoSansBengali-Regular.ttf'));
```
