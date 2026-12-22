import { JuktoError, JuktoFontError } from '../errors.ts';

/** The raw C functions of harfbuzz.wasm that Jukto calls. */
interface HarfBuzzExports {
  memory: WebAssembly.Memory;
  __wasm_call_ctors(): void;
  malloc(size: number): number;
  free(ptr: number): void;
  hb_blob_create(data: number, length: number, mode: number, userData: number, destroy: number): number;
  hb_blob_destroy(blob: number): void;
  hb_blob_get_data(blob: number, lengthPtr: number): number;
  hb_face_create(blob: number, index: number): number;
  hb_face_destroy(face: number): void;
  hb_face_get_upem(face: number): number;
  hb_face_reference_table(face: number, tag: number): number;
  hb_face_collect_unicodes(face: number, set: number): void;
  hb_font_create(face: number): number;
  hb_font_destroy(font: number): void;
  hb_font_get_glyph_h_advance(font: number, glyph: number): number;
  hb_set_create(): number;
  hb_set_destroy(set: number): void;
  hb_set_get_population(set: number): number;
  hb_set_next_many(set: number, codepoint: number, out: number, size: number): number;
  hb_buffer_create(): number;
  hb_buffer_destroy(buffer: number): void;
  hb_buffer_clear_contents(buffer: number): void;
  hb_buffer_add_utf16(buffer: number, text: number, length: number, offset: number, itemLength: number): void;
  hb_buffer_set_direction(buffer: number, direction: number): void;
  hb_buffer_set_script(buffer: number, script: number): void;
  hb_buffer_set_language(buffer: number, language: number): void;
  hb_buffer_set_flags(buffer: number, flags: number): void;
  hb_buffer_set_cluster_level(buffer: number, level: number): void;
  hb_buffer_get_length(buffer: number): number;
  hb_buffer_get_glyph_infos(buffer: number, lengthPtr: number): number;
  hb_buffer_get_glyph_positions(buffer: number, lengthPtr: number): number;
  hb_language_from_string(text: number, length: number): number;
  hb_shape(font: number, buffer: number, features: number, count: number): void;
}

/** One positioned glyph, in font units, in visual order. */
export interface Glyph {
  /** Glyph index in the font. */
  readonly gid: number;
  /** UTF-16 index in the shaped text of the character this glyph starts at. */
  readonly cluster: number;
  /** How far the pen moves to the right after this glyph. */
  readonly xAdvance: number;
  /** How far the glyph is drawn to the right of the pen. */
  readonly xOffset: number;
  /** How far the glyph is drawn above the baseline. */
  readonly yOffset: number;
  /** Splitting the text before this glyph's cluster needs reshaping. */
  readonly unsafeToBreak: boolean;
}

export interface Feature {
  tag: string;
  value: number;
}

export interface ShapeRequest {
  text: string;
  start: number;
  end: number;
  script: string;
  language: string;
  rtl: boolean;
  features: readonly Feature[];
}

export const tagOf = (s: string): number =>
  ((s.charCodeAt(0) << 24) | (s.charCodeAt(1) << 16) | (s.charCodeAt(2) << 8) | s.charCodeAt(3)) >>> 0;

const DIRECTION_LTR = 4;
const DIRECTION_RTL = 5;
const CLUSTER_MONOTONE_CHARACTERS = 1;
const MEMORY_MODE_WRITABLE = 2;
// BOT | EOT | REMOVE_DEFAULT_IGNORABLES: joiners shape the text but leave no
// glyph behind, so their characters stay with the previous cluster.
const BUFFER_FLAGS = 0x1 | 0x2 | 0x8;
const SET_END = 0xffffffff;
/** Glyphs a font may make of one character. No real font comes close, but a crafted one could fill the memory. */
const MAX_EXPANSION = 8;

const encoder = new TextEncoder();

/** Languages HarfBuzz learns; it never forgets one and searches them one by one. */
const MAX_LANGUAGES = 1000;
/** Combinations of script, language and features HarfBuzz prepares for a font before it starts anew. */
const MAX_PLANS = 200;

/** An opened font inside the WebAssembly heap. */
export interface NativeFont {
  readonly blob: number;
  readonly index: number;
  readonly data: number;
  face: number;
  font: number;
  readonly plans: Set<string>;
}

/** What is left after {@link HarfBuzz.release}. */
const RELEASED = { memory: { buffer: new ArrayBuffer(0) } } as unknown as HarfBuzzExports;

/** Thin typed wrapper around one instance of harfbuzz.wasm. */
export class HarfBuzz {
  #x: HarfBuzzExports;
  readonly #buffer: number;
  readonly #lengthPtr: number;
  readonly #languages = new Map<string, number>();
  #text = 0;
  #textCapacity = 0;

  private constructor(exports: HarfBuzzExports) {
    this.#x = exports;
    this.#buffer = exports.hb_buffer_create();
    this.#lengthPtr = exports.malloc(4);
  }

  static async create(module: WebAssembly.Module): Promise<HarfBuzz> {
    let memory: WebAssembly.Memory | undefined;
    const fail = (): never => {
      throw new JuktoError('ENGINE', 'HarfBuzz stopped unexpectedly');
    };
    try {
      const instance = await WebAssembly.instantiate(module, {
        env: {
          _abort_js: fail,
          _emscripten_runtime_keepalive_clear: () => {},
          _setitimer_js: () => 0,
          emscripten_resize_heap: (size: number) => {
            if (!memory) return 0;
            const missing = (size >>> 0) - memory.buffer.byteLength;
            try {
              if (missing > 0) memory.grow(Math.ceil(missing / 65536));
              return 1;
            } catch {
              return 0;
            }
          },
        },
        wasi_snapshot_preview1: { proc_exit: fail },
      });
      const exports = instance.exports as unknown as HarfBuzzExports;
      memory = exports.memory;
      exports.__wasm_call_ctors();
      return new HarfBuzz(exports);
    } catch (cause) {
      throw new JuktoError('WASM_LOAD', 'The WebAssembly module is not the HarfBuzz build Jukto expects', { cause });
    }
  }

  get memoryBytes(): number {
    return this.#x.memory.buffer.byteLength;
  }

  /** Lets the garbage collector have the memory. Nothing may be called afterwards. */
  release(): void {
    this.#x = RELEASED;
  }

  #alloc(size: number): number {
    const ptr = this.#x.malloc(size);
    if (!ptr) throw new JuktoError('ENGINE', 'HarfBuzz ran out of memory');
    return ptr;
  }

  openFont(bytes: Uint8Array, index: number): NativeFont {
    const x = this.#x;
    const data = this.#alloc(bytes.length);
    new Uint8Array(x.memory.buffer).set(bytes, data);
    const blob = x.hb_blob_create(data, bytes.length, MEMORY_MODE_WRITABLE, 0, 0);
    const face = x.hb_face_create(blob, index);
    return { data, blob, index, face, font: x.hb_font_create(face), plans: new Set() };
  }

  /** HarfBuzz keeps a plan for every combination in the font, and searches them one by one. */
  #plan(native: NativeFont, key: string): void {
    if (native.plans.has(key)) return;
    if (native.plans.size >= MAX_PLANS) {
      const x = this.#x;
      x.hb_font_destroy(native.font);
      x.hb_face_destroy(native.face);
      native.face = x.hb_face_create(native.blob, native.index);
      native.font = x.hb_font_create(native.face);
      native.plans.clear();
    }
    native.plans.add(key);
  }

  closeFont(native: NativeFont): void {
    this.#x.hb_font_destroy(native.font);
    this.#x.hb_face_destroy(native.face);
    this.#x.hb_blob_destroy(native.blob);
    this.#x.free(native.data);
  }

  /** Copies one font table; empty when the font does not have it. */
  table(native: NativeFont, tag: string): Uint8Array {
    const x = this.#x;
    const blob = x.hb_face_reference_table(native.face, tagOf(tag));
    const ptr = x.hb_blob_get_data(blob, this.#lengthPtr);
    const length = new Uint32Array(x.memory.buffer, this.#lengthPtr, 1)[0] as number;
    const copy = new Uint8Array(x.memory.buffer).slice(ptr, ptr + length);
    x.hb_blob_destroy(blob);
    return copy;
  }

  upem(native: NativeFont): number {
    return this.#x.hb_face_get_upem(native.face);
  }

  advance(native: NativeFont, gid: number): number {
    return this.#x.hb_font_get_glyph_h_advance(native.font, gid);
  }

  unicodes(native: NativeFont): Uint32Array {
    const x = this.#x;
    const set = x.hb_set_create();
    try {
      x.hb_face_collect_unicodes(native.face, set);
      const size = x.hb_set_get_population(set);
      if (size === 0) return new Uint32Array(0);
      const out = this.#alloc(size * 4);
      const count = x.hb_set_next_many(set, SET_END, out, size);
      const copy = new Uint32Array(x.memory.buffer, out, count).slice();
      x.free(out);
      return copy;
    } finally {
      x.hb_set_destroy(set);
    }
  }

  #language(tag: string): number {
    if (this.#languages.size >= MAX_LANGUAGES && !this.#languages.has(tag)) {
      // Nobody writes that many; the part before the first hyphen decides almost everything.
      tag = tag.split('-', 1)[0] as string;
      if (tag.length > 3 || (this.#languages.size >= 2 * MAX_LANGUAGES && !this.#languages.has(tag))) tag = 'und';
    }
    let ptr = this.#languages.get(tag);
    if (ptr === undefined) {
      const bytes = encoder.encode(tag);
      const text = this.#alloc(bytes.length + 1);
      new Uint8Array(this.#x.memory.buffer).set(bytes, text);
      ptr = this.#x.hb_language_from_string(text, bytes.length);
      this.#x.free(text);
      this.#languages.set(tag, ptr);
    }
    return ptr;
  }

  shape(native: NativeFont, request: ShapeRequest): Glyph[] {
    const x = this.#x;
    const { text, start, end, features } = request;
    if (text.length > this.#textCapacity) {
      if (this.#text) x.free(this.#text);
      this.#textCapacity = 0;
      this.#text = this.#alloc(text.length * 2);
      this.#textCapacity = text.length;
    }
    const language = this.#language(request.language);
    const wanted = features.map((f) => f.tag + f.value).join();
    this.#plan(native, `${request.script},${request.rtl},${language},${wanted}`);
    const units = new Uint16Array(x.memory.buffer, this.#text, text.length);
    for (let i = 0; i < text.length; i++) units[i] = text.charCodeAt(i);

    const buffer = this.#buffer;
    x.hb_buffer_clear_contents(buffer);
    x.hb_buffer_set_flags(buffer, BUFFER_FLAGS);
    x.hb_buffer_set_cluster_level(buffer, CLUSTER_MONOTONE_CHARACTERS);
    x.hb_buffer_add_utf16(buffer, this.#text, text.length, start, end - start);
    x.hb_buffer_set_direction(buffer, request.rtl ? DIRECTION_RTL : DIRECTION_LTR);
    x.hb_buffer_set_script(buffer, tagOf(request.script));
    x.hb_buffer_set_language(buffer, language);

    let featurePtr = 0;
    if (features.length > 0) {
      featurePtr = this.#alloc(features.length * 16);
      const view = new Uint32Array(x.memory.buffer, featurePtr, features.length * 4);
      view.set(features.flatMap((f) => [tagOf(f.tag), f.value, 0, SET_END]));
    }
    x.hb_shape(native.font, buffer, featurePtr, features.length);
    if (featurePtr) x.free(featurePtr);

    const count = x.hb_buffer_get_length(buffer);
    if (count > (end - start) * MAX_EXPANSION + 64) {
      throw new JuktoFontError('FONT_INVALID', `The font turns ${end - start} characters into ${count} glyphs`);
    }
    const infoPtr = x.hb_buffer_get_glyph_infos(buffer, 0);
    const positionPtr = x.hb_buffer_get_glyph_positions(buffer, 0);
    const infos = new Uint32Array(x.memory.buffer, infoPtr, count * 5);
    const positions = new Int32Array(x.memory.buffer, positionPtr, count * 5);
    const glyphs: Glyph[] = new Array(count);
    for (let i = 0, o = 0; i < count; i++, o += 5) {
      glyphs[i] = {
        gid: infos[o] as number,
        cluster: infos[o + 2] as number,
        xAdvance: positions[o] as number,
        xOffset: positions[o + 2] as number,
        yOffset: positions[o + 3] as number,
        unsafeToBreak: ((infos[o + 1] as number) & 1) === 1,
      };
    }
    return glyphs;
  }
}
