import { JuktoError } from '../errors.ts';
import { tagOf } from '../wasm/harfbuzz.ts';
import { tableTags } from './sfnt.ts';

/** The raw C functions of harfbuzz-subset.wasm that Jukto calls. */
interface SubsetExports {
  memory: WebAssembly.Memory;
  _initialize?(): void;
  malloc(size: number): number;
  free(ptr: number): void;
  hb_blob_create(data: number, length: number, mode: number, userData: number, destroy: number): number;
  hb_blob_destroy(blob: number): void;
  hb_blob_get_length(blob: number): number;
  hb_blob_get_data(blob: number, lengthPtr: number): number;
  hb_face_create(blob: number, index: number): number;
  hb_face_destroy(face: number): void;
  hb_face_reference_blob(face: number): number;
  hb_set_add(set: number, value: number): void;
  hb_subset_input_create_or_fail(): number;
  hb_subset_input_destroy(input: number): void;
  hb_subset_input_glyph_set(input: number): number;
  hb_subset_input_set(input: number, kind: number): number;
  hb_subset_input_set_flags(input: number, flags: number): void;
  hb_subset_input_pin_all_axes_to_default(input: number, face: number): number;
  hb_subset_or_fail(face: number, input: number): number;
}

const MEMORY_MODE_WRITABLE = 2;
/** NO_HINTING | RETAIN_GIDS | NOTDEF_OUTLINE */
const FLAGS = 0x1 | 0x2 | 0x40;
const SET_DROP_TABLES = 3;
// A PDF viewer positions glyphs by ID, so it needs outlines and metrics only.
const DROP_ALWAYS = ['GSUB', 'GPOS', 'GDEF', 'BASE', 'JSTF', 'MATH', 'STAT', 'name', 'meta'];
const DROP_TRUETYPE = [...DROP_ALWAYS, 'cmap', 'post', 'OS/2'];

/** Typed wrapper around one instance of harfbuzz-subset.wasm. */
export class Subsetter {
  readonly #x: SubsetExports;

  private constructor(exports: SubsetExports) {
    this.#x = exports;
  }

  static async create(module: WebAssembly.Module): Promise<Subsetter> {
    try {
      const { exports } = await WebAssembly.instantiate(module, {});
      const subsetter = exports as unknown as SubsetExports;
      subsetter._initialize?.();
      return new Subsetter(subsetter);
    } catch (cause) {
      throw new JuktoError('WASM_LOAD', 'The WebAssembly module is not the HarfBuzz subset build Jukto expects', {
        cause,
      });
    }
  }

  get memoryBytes(): number {
    return this.#x.memory.buffer.byteLength;
  }

  /** Keeps the given glyphs under their original IDs. */
  subset(bytes: Uint8Array, index: number, glyphs: Iterable<number>, variable: boolean): Uint8Array {
    const x = this.#x;
    const data = x.malloc(bytes.length);
    if (!data) throw new JuktoError('ENGINE', 'HarfBuzz ran out of memory');
    let blob = 0;
    let face = 0;
    let input = 0;
    let result = 0;
    let output = 0;
    try {
      new Uint8Array(x.memory.buffer).set(bytes, data);
      blob = x.hb_blob_create(data, bytes.length, MEMORY_MODE_WRITABLE, 0, 0);
      face = x.hb_face_create(blob, index);
      input = x.hb_subset_input_create_or_fail();
      if (!input) throw new JuktoError('ENGINE', 'HarfBuzz ran out of memory');
      const set = x.hb_subset_input_glyph_set(input);
      x.hb_set_add(set, 0);
      for (const gid of glyphs) x.hb_set_add(set, gid);
      const truetype = !this.#isCff(bytes, index);
      const drop = x.hb_subset_input_set(input, SET_DROP_TABLES);
      for (const tag of truetype ? DROP_TRUETYPE : DROP_ALWAYS) x.hb_set_add(drop, tagOf(tag));
      x.hb_subset_input_set_flags(input, FLAGS);
      if (variable) x.hb_subset_input_pin_all_axes_to_default(input, face);
      result = x.hb_subset_or_fail(face, input);
      if (!result) throw new JuktoError('SUBSET_FAILED', 'HarfBuzz could not subset the font');
      output = x.hb_face_reference_blob(result);
      const start = x.hb_blob_get_data(output, 0);
      const subset = new Uint8Array(x.memory.buffer).slice(start, start + x.hb_blob_get_length(output));
      const tags = tableTags(subset);
      if (!tags.has('glyf') && !tags.has('CFF ')) {
        throw new JuktoError('SUBSET_FAILED', 'The subset font came out without outlines');
      }
      return subset;
    } finally {
      if (output) x.hb_blob_destroy(output);
      if (result) x.hb_face_destroy(result);
      if (input) x.hb_subset_input_destroy(input);
      if (face) x.hb_face_destroy(face);
      if (blob) x.hb_blob_destroy(blob);
      x.free(data);
    }
  }

  #isCff(bytes: Uint8Array, index: number): boolean {
    if (String.fromCharCode(...bytes.subarray(0, 4)) !== 'ttcf') return tableTags(bytes).has('CFF ');
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    return tableTags(bytes.subarray(view.getUint32(12 + index * 4))).has('CFF ');
  }
}
