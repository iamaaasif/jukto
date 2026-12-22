import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { fontBytes } from '../../../tests/support/fonts.ts';
import { createJukto, JuktoError } from '../src/index.ts';

const wasmUrl = new URL('../src/wasm/harfbuzz.wasm', import.meta.url);
const wasmBytes = new Uint8Array(readFileSync(wasmUrl));

describe('loading the shaping engine', () => {
  const sources = {
    'the default location': undefined,
    'a URL': wasmUrl,
    'a URL string': wasmUrl.href,
    'an ArrayBuffer': wasmBytes.slice().buffer,
    'a Uint8Array': wasmBytes,
    'a compiled module': new WebAssembly.Module(wasmBytes),
    'the inline build': 'inline' as const,
  };
  for (const [label, wasm] of Object.entries(sources)) {
    test(`accepts ${label}`, async () => {
      const jukto = await createJukto({ wasm });
      jukto.registerFont('bn', fontBytes('Noto Sans Bengali'));
      expect(jukto.shape('ক্ষ', { font: 'bn', size: 10 }).runs[0]?.glyphs).toHaveLength(1);
      jukto.dispose();
    });
  }

  test('reports a wasm source it cannot use with a typed error', async () => {
    await expect(createJukto({ wasm: new Uint8Array([1, 2, 3]) })).rejects.toBeInstanceOf(JuktoError);
    await expect(createJukto({ wasm: new URL('./missing.wasm', import.meta.url) })).rejects.toMatchObject({
      code: 'WASM_LOAD',
    });
  });

  test('refuses to work after dispose()', async () => {
    const jukto = await createJukto();
    jukto.registerFont('bn', fontBytes('Noto Sans Bengali'));
    jukto.dispose();
    jukto.dispose();
    expect(() => jukto.shape('ক', { font: 'bn', size: 10 })).toThrow(expect.objectContaining({ code: 'DISPOSED' }));
  });
});
