# Call HarfBuzz through its raw WebAssembly exports

## Context

harfbuzzjs 1.6 has a class API, but its module loads the binary with top-level `await` and offers no way to pass in a binary. Cloudflare Workers, bundlers and pages with a strict content policy need exactly that.

## Decision

`packages/core/src/wasm/harfbuzz.ts` wraps the exported C functions itself, about 200 lines. Only the two `.wasm` files of harfbuzzjs are used, copied at build time. `createJukto({ wasm })` takes a URL, bytes, a compiled module or `'inline'`.

## Alternatives

- The class API of harfbuzzjs: no choice of binary, no use in Workers.
- Our own HarfBuzz build with Emscripten: full control, but a toolchain to maintain. Not needed so far, as `HB_TINY` contains everything Jukto calls.

## Cost

A harfbuzzjs upgrade can remove an export. The tests fail then, and the version is pinned.
