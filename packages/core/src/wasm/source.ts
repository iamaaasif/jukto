import { JuktoError } from '../errors.ts';

/** Where to load a HarfBuzz WebAssembly binary from. */
export type WasmSource = string | URL | ArrayBuffer | Uint8Array | WebAssembly.Module | 'inline';

export type WasmKind = 'shape' | 'subset';

// The literal `new URL(..., import.meta.url)` form is what bundlers look for.
const defaultUrl = (kind: WasmKind): URL =>
  kind === 'shape' ? new URL('./harfbuzz.wasm', import.meta.url) : new URL('./harfbuzz-subset.wasm', import.meta.url);

const defaults = new Map<WasmKind, Promise<WebAssembly.Module>>();

async function readUrl(url: URL): Promise<BufferSource> {
  if (url.protocol === 'file:') {
    // Node's fetch() does not read files. Looked up at run time so bundlers
    // for browsers and Workers never see a Node import.
    const fs = (globalThis as { process?: { getBuiltinModule?: (id: string) => unknown } }).process?.getBuiltinModule?.(
      'node:fs/promises',
    ) as { readFile(p: URL): Promise<Uint8Array<ArrayBuffer>> } | undefined;
    if (fs) return fs.readFile(url);
  }
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url.href}`);
  return response.arrayBuffer();
}

function decodeBase64(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function compile(source: WasmSource, kind: WasmKind): Promise<WebAssembly.Module> {
  if (source instanceof WebAssembly.Module) return source;
  if (source === 'inline') {
    const inline = kind === 'shape' ? import('./inline-shape.generated.ts') : import('./inline-subset.generated.ts');
    return WebAssembly.compile(decodeBase64((await inline).wasm));
  }
  if (typeof source === 'string') {
    const base = (globalThis as { location?: { href?: string } }).location?.href;
    return WebAssembly.compile(await readUrl(new URL(source, base)));
  }
  if (source instanceof URL) return WebAssembly.compile(await readUrl(source));
  return WebAssembly.compile(source as BufferSource);
}

/** Compiles a HarfBuzz binary; the default one is compiled once per process. */
export async function loadModule(source: WasmSource | undefined, kind: WasmKind): Promise<WebAssembly.Module> {
  try {
    if (source !== undefined) return await compile(source, kind);
    let shared = defaults.get(kind);
    if (!shared) {
      shared = compile(defaultUrl(kind), kind);
      defaults.set(kind, shared);
      // A failed download must not poison later attempts.
      shared.catch(() => defaults.delete(kind));
    }
    return await shared;
  } catch (cause) {
    throw new JuktoError(
      'WASM_LOAD',
      `Could not load the HarfBuzz ${kind} WebAssembly: ${cause instanceof Error ? cause.message : String(cause)}. ` +
        `Pass \`${kind === 'shape' ? 'wasm' : 'subsetWasm'}\` to createJukto(), for example 'inline'.`,
      { cause },
    );
  }
}
