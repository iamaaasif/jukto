import { JuktoError, JuktoFontError } from '../errors.ts';
import { cffCharset } from '../subset/cff.ts';
import type { HarfBuzz, NativeFont } from '../wasm/harfbuzz.ts';
import { CodePointSet } from './coverage.ts';

/** How the font describes its outlines: `truetype` (quadratic, `glyf`) or `cff` (cubic, most `.otf` files). */
export type FontFormat = 'truetype' | 'cff';

/** A font registered with {@link Jukto.registerFont}. */
export interface FontHandle {
  /** The name it was registered under. */
  readonly name: string;
  /** The name inside the font file, reduced to the characters a PDF name can hold. */
  readonly postScriptName: string;
  /** Font units per em: divide by it and multiply by the size to get points. */
  readonly unitsPerEm: number;
  /** Font-unit metrics from `hhea`, `OS/2`, `head` and `post`. */
  readonly ascent: number;
  /** Negative: below the baseline. */
  readonly descent: number;
  /** Extra space the font asks for between lines. */
  readonly lineGap: number;
  /** Height of capital letters. */
  readonly capHeight: number;
  /** Degrees counter-clockwise from upright; negative for ordinary italics. */
  readonly italicAngle: number;
  /** CSS weight: 400 is regular, 700 bold. */
  readonly weight: number;
  /** Whether all glyphs have the same width. */
  readonly fixedPitch: boolean;
  /** Box around all glyphs: left, bottom, right, top. */
  readonly bbox: readonly [number, number, number, number];
  /** The kind of outlines. */
  readonly format: FontFormat;
  /** Whether the font maps this code point to a glyph. */
  has(codePoint: number): boolean;
}

const view = (bytes: Uint8Array): DataView => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
const ascii = (bytes: Uint8Array, at: number): string => String.fromCharCode(...bytes.subarray(at, at + 4));

const invalid = (name: string, why: string): JuktoFontError =>
  new JuktoFontError('FONT_INVALID', `Font "${name}" cannot be used: ${why}`);

/** Checks the container before HarfBuzz sees it, so failures get a clear reason. */
export function checkContainer(name: string, bytes: Uint8Array, index: number): void {
  if (bytes.length < 12) throw invalid(name, 'the file is empty or cut short');
  const magic = ascii(bytes, 0);
  if (magic === 'wOFF' || magic === 'wOF2') {
    throw new JuktoFontError(
      'FONT_UNSUPPORTED',
      `Font "${name}" is a WOFF file, which PDF cannot embed. Use the .ttf or .otf version.`,
    );
  }
  let count = 1;
  if (magic === 'ttcf') count = view(bytes).getUint32(8);
  else if (magic !== 'OTTO' && magic !== 'true' && magic !== '\0\u0001\0\0') {
    throw invalid(name, 'it is not a TrueType or OpenType file');
  }
  if (!Number.isInteger(index) || index < 0 || index >= count) {
    throw invalid(name, `it has ${count} face(s), so index ${index} does not exist`);
  }
}

function postScriptName(table: Uint8Array): string {
  if (table.length < 6) return '';
  const v = view(table);
  const strings = v.getUint16(4);
  let found = '';
  for (let i = 0; i < v.getUint16(2) && 6 + i * 12 + 12 <= table.length; i++) {
    const at = 6 + i * 12;
    if (v.getUint16(at + 6) !== 6) continue;
    const bytes = table.subarray(strings + v.getUint16(at + 10), strings + v.getUint16(at + 10) + v.getUint16(at + 8));
    const wide = v.getUint16(at) !== 1;
    let value = '';
    for (let k = wide ? 1 : 0; k < bytes.length; k += wide ? 2 : 1) value += String.fromCharCode(bytes[k] as number);
    // Windows names are the ones every font has; prefer them over Macintosh.
    if (wide) return value;
    found = value;
  }
  return found;
}

/** Keeps the characters a PDF name can hold without escaping. */
const pdfSafe = (s: string): string => s.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 63);

export interface EmbeddingRights {
  allowed: boolean;
  previewAndPrint: boolean;
  subsetting: boolean;
}

/** A registered font: metrics, coverage and the live HarfBuzz objects. */
export class Font implements FontHandle {
  readonly name: string;
  readonly bytes: Uint8Array;
  readonly index: number;
  readonly native: NativeFont;
  readonly postScriptName: string;
  readonly unitsPerEm: number;
  readonly ascent: number;
  readonly descent: number;
  readonly lineGap: number;
  readonly capHeight: number;
  readonly italicAngle: number;
  readonly weight: number;
  readonly fixedPitch: boolean;
  readonly bbox: readonly [number, number, number, number];
  readonly format: FontFormat;
  readonly variable: boolean;
  readonly glyphCount: number;
  readonly embedding: EmbeddingRights;
  /** The CID of each glyph in a CID-keyed CFF font. */
  readonly cids: Uint16Array | undefined;
  readonly #hb: HarfBuzz;
  readonly #coverage: CodePointSet;
  readonly #advances = new Map<number, number>();
  #closed = false;

  constructor(hb: HarfBuzz, name: string, bytes: Uint8Array, index: number) {
    checkContainer(name, bytes, index);
    this.#hb = hb;
    this.name = name;
    this.bytes = bytes;
    this.index = index;
    this.native = hb.openFont(bytes, index);
    try {
      const table = (tag: string, min = 0): Uint8Array => {
        const data = hb.table(this.native, tag);
        if (data.length < min) throw invalid(name, `the "${tag}" table is missing or damaged`);
        return data;
      };
      const head = view(table('head', 54));
      const hhea = view(table('hhea', 36));
      const maxp = view(table('maxp', 6));
      table('hmtx', 1);
      table('cmap', 4);
      this.glyphCount = maxp.getUint16(4);
      this.unitsPerEm = head.getUint16(18);
      if (this.unitsPerEm < 16 || this.unitsPerEm > 16384) throw invalid(name, 'the units per em are out of range');
      if (this.glyphCount === 0) throw invalid(name, 'it has no glyphs');

      if (table('glyf').length > 0) this.format = 'truetype';
      else if (table('CFF ').length > 0) this.format = 'cff';
      else {
        throw new JuktoFontError(
          'FONT_UNSUPPORTED',
          `Font "${name}" has no TrueType or CFF outlines (bitmap, colour-only and CFF2 fonts are not supported)`,
        );
      }
      this.cids = this.format === 'cff' ? cffCharset(table('CFF '), this.glyphCount) : undefined;
      this.variable = table('fvar').length > 0;
      this.bbox = [head.getInt16(36), head.getInt16(38), head.getInt16(40), head.getInt16(42)];
      this.ascent = hhea.getInt16(4);
      this.descent = hhea.getInt16(6);
      this.lineGap = hhea.getInt16(8);

      const os2Bytes = table('OS/2');
      const os2 = view(os2Bytes);
      const fsType = os2Bytes.length >= 10 ? os2.getUint16(8) : 0;
      this.weight = os2Bytes.length >= 6 ? os2.getUint16(4) || 400 : 400;
      const capHeight = os2Bytes.length >= 90 && os2.getUint16(0) >= 2 ? os2.getInt16(88) : 0;
      this.capHeight = capHeight > 0 ? capHeight : Math.round(this.ascent * 0.7);
      this.embedding = {
        allowed: (fsType & 0xf) !== 2 && (fsType & 0x200) === 0,
        previewAndPrint: (fsType & 0xf) === 4,
        subsetting: (fsType & 0x100) === 0,
      };
      const postBytes = table('post');
      const post = view(postBytes);
      this.italicAngle = postBytes.length >= 16 ? post.getInt32(4) / 65536 : 0;
      this.fixedPitch = postBytes.length >= 16 && post.getUint32(12) !== 0;
      this.postScriptName = pdfSafe(postScriptName(table('name'))) || pdfSafe(name) || 'JuktoFont';
      this.#coverage = new CodePointSet(hb.unicodes(this.native));
    } catch (error) {
      hb.closeFont(this.native);
      if (error instanceof JuktoFontError) throw error;
      throw new JuktoFontError('FONT_INVALID', `Font "${name}" cannot be used: the file is damaged`, { cause: error });
    }
  }

  has(codePoint: number): boolean {
    return this.#coverage.has(codePoint);
  }

  /** The unshaped advance of a glyph in font units. */
  advance(gid: number): number {
    let value = this.#advances.get(gid);
    if (value === undefined) {
      if (this.#closed) throw new JuktoError('FONT_UNKNOWN', `Font "${this.name}" was removed`);
      value = this.#hb.advance(this.native, gid);
      this.#advances.set(gid, value);
    }
    return value;
  }

  close(): void {
    this.#closed = true;
    this.#hb.closeFont(this.native);
  }
}
