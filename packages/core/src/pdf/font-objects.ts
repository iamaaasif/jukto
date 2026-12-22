import type { Font } from '../fonts/font.ts';
import type { CidEntry } from './cids.ts';
import { toUnicodeCMap } from './tounicode.ts';

/**
 * A PDF value without any library's types: a string is a name, `text` a
 * literal string, `ref` the id of another {@link PdfObject}.
 */
export type PdfValue =
  | number
  | string
  | readonly PdfValue[]
  | { readonly text: string }
  | { readonly ref: string }
  | { readonly dict: PdfDict };

/** A PDF dictionary; keys have no leading slash. */
export interface PdfDict {
  readonly [key: string]: PdfValue;
}

/** One indirect object. Streams are uncompressed and have no `Length` yet. */
export interface PdfObject {
  /** Unique in the document. Fonts that share an object repeat its id. */
  readonly id: string;
  /** The object, or the dictionary of the stream. */
  readonly dict: PdfDict;
  /** Contents, when the object is a stream. */
  readonly stream?: Uint8Array;
}

/** `W` array of a CIDFont: runs of neighbouring CIDs (ISO 32000-1, 9.7.4.3). */
export function widthArray(widths: readonly (readonly [cid: number, width: number])[]): PdfValue[] {
  const out: PdfValue[] = [];
  let group: number[] = [];
  let previous = -2;
  for (const [cid, width] of [...widths].sort((a, b) => a[0] - b[0])) {
    if (cid !== previous + 1) {
      group = [];
      out.push(cid, group);
    }
    group.push(width);
    previous = cid;
  }
  return out;
}

const FLAG_FIXED_PITCH = 1;
const FLAG_SYMBOLIC = 4;
const FLAG_ITALIC = 64;

/** The font file and descriptor that all resources of one font share. */
export function sharedObjects(
  font: Font,
  id: string,
  baseFont: string,
  file: Uint8Array,
  bbox: readonly number[],
): PdfObject[] {
  const scale = (n: number): number => Math.round((n * 1000) / font.unitsPerEm);
  const truetype = font.format === 'truetype';
  return [
    // ISO 32000-1, 9.9: embedded font programs. CFF outlines go in without the
    // OpenType file around them: viewers built on FreeType (poppler, PDFium)
    // would take the CIDs of a CID-keyed font for glyph IDs.
    {
      id: `${id}:file`,
      dict: truetype ? { Length1: file.length } : { Subtype: 'CIDFontType0C' },
      stream: file,
    },
    // ISO 32000-1, 9.8: font descriptors.
    {
      id: `${id}:descriptor`,
      dict: {
        Type: 'FontDescriptor',
        FontName: baseFont,
        Flags: FLAG_SYMBOLIC | (font.fixedPitch ? FLAG_FIXED_PITCH : 0) | (font.italicAngle !== 0 ? FLAG_ITALIC : 0),
        FontBBox: bbox.map(scale),
        ItalicAngle: Math.round(font.italicAngle * 1000) / 1000,
        Ascent: scale(font.ascent),
        Descent: scale(font.descent),
        CapHeight: scale(font.capHeight),
        // No table stores the stem width; this is the usual estimate from the weight.
        StemV: Math.round(50 + (font.weight / 65) ** 2),
        [truetype ? 'FontFile2' : 'FontFile3']: { ref: `${id}:file` },
      },
    },
  ];
}

/** The objects of one Type0 font resource (ISO 32000-1, 9.7). */
export function resourceObjects(
  font: Font,
  sharedId: string,
  id: string,
  baseFont: string,
  table: ReadonlyMap<number, CidEntry>,
  firstComposite: number,
): PdfObject[] {
  const entries = [...table].sort((a, b) => a[0] - b[0]);
  const truetype = font.format === 'truetype';
  const objects: PdfObject[] = [];
  if (truetype) {
    const map = new Uint8Array((Math.max(...table.keys()) + 1) * 2);
    for (const [cid, entry] of entries) {
      const gid = entry.composite === undefined ? entry.gid : firstComposite + entry.composite;
      map.set([gid >> 8, gid & 0xff], cid * 2);
    }
    objects.push({ id: `${id}:gids`, dict: {}, stream: map });
  }
  const cmap = toUnicodeCMap(entries.map(([cid, { text }]) => [cid, text]));
  objects.push(
    { id: `${id}:unicode`, dict: {}, stream: new TextEncoder().encode(cmap) },
    {
      id: `${id}:cidfont`,
      dict: {
        Type: 'Font',
        Subtype: truetype ? 'CIDFontType2' : 'CIDFontType0',
        BaseFont: baseFont,
        CIDSystemInfo: { dict: { Registry: { text: 'Adobe' }, Ordering: { text: 'Identity' }, Supplement: 0 } },
        FontDescriptor: { ref: `${sharedId}:descriptor` },
        W: widthArray(entries.map(([cid, { width }]) => [cid, width])),
        ...(truetype ? { CIDToGIDMap: { ref: `${id}:gids` } } : {}),
      },
    },
    {
      id,
      dict: {
        Type: 'Font',
        Subtype: 'Type0',
        BaseFont: baseFont,
        Encoding: 'Identity-H',
        DescendantFonts: [{ ref: `${id}:cidfont` }],
        ToUnicode: { ref: `${id}:unicode` },
      },
    },
  );
  return objects;
}
