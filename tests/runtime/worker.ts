// The suite inside a Cloudflare Worker, which can neither compile WebAssembly
// at run time nor read files: both arrive as modules.
import wasm from './harfbuzz.wasm';
import subsetWasm from './harfbuzz-subset.wasm';
import { runSuite, type SuiteInput } from './suite.ts';

export default {
  async fetch(request: Request): Promise<Response> {
    const form = await request.formData();
    const input = JSON.parse(form.get('input') as string) as SuiteInput;
    input.fonts = await Promise.all(
      input.fonts.map(async ([name]) => {
        const file = form.get(name) as unknown as Blob;
        return [name, new Uint8Array(await file.arrayBuffer())] as [string, Uint8Array];
      }),
    );
    return Response.json(await runSuite(input, [{ wasm, subsetWasm }]));
  },
};
