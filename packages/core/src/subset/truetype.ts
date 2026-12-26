import type { CompositeGlyph, GlyphPart } from '../pdf/cids.ts';

/** Tables PDF uses of a TrueType font (ISO 32000-1, 9.9). */
const KEEP = ['cvt ', 'fpgm', 'glyf', 'head', 'hhea', 'hmtx', 'loca', 'maxp', 'prep'];

const ARGS_ARE_WORDS = 0x0001;
const ARGS_ARE_XY = 0x0002;
const MORE_COMPONENTS = 0x0020;

const viewOf = (b: Uint8Array): DataView => new DataView(b.buffer, b.byteOffset, b.byteLength);
const fitsByte = (n: number): boolean => n >= -128 && n <= 127;

function checksum(bytes: Uint8Array): number {
  let sum = 0;
  for (let i = 0; i < bytes.length; i += 4) {
    const word =
      ((bytes[i] as number) << 24) | ((bytes[i + 1] ?? 0) << 16) | ((bytes[i + 2] ?? 0) << 8) | (bytes[i + 3] ?? 0);
    sum = (sum + word) >>> 0;
  }
  return sum;
}

/** Writes a font file from its tables. */
function buildFont(version: number, tables: ReadonlyMap<string, Uint8Array>): Uint8Array {
  const tags = [...tables.keys()].sort();
  const headerSize = 12 + tags.length * 16;
  let size = headerSize;
  for (const table of tables.values()) size += (table.length + 3) & ~3;
  const out = new Uint8Array(size);
  const view = viewOf(out);
  const log = Math.floor(Math.log2(tags.length));
  view.setUint32(0, version);
  view.setUint16(4, tags.length);
  view.setUint16(6, 16 << log);
  view.setUint16(8, log);
  view.setUint16(10, tags.length * 16 - (16 << log));
  let at = headerSize;
  let head = 0;
  tags.forEach((tag, i) => {
    const table = tables.get(tag) as Uint8Array;
    if (tag === 'head') head = at;
    const record = 12 + i * 16;
    for (let k = 0; k < 4; k++) out[record + k] = tag.charCodeAt(k);
    view.setUint32(record + 4, checksum(table));
    view.setUint32(record + 8, at);
    view.setUint32(record + 12, table.length);
    out.set(table, at);
    at += (table.length + 3) & ~3;
  });
  view.setUint32(head + 8, (0xb1b0afba - checksum(out)) >>> 0);
  return out;
}

/** Encodes a composite glyph that places existing glyphs side by side. */
function compositeGlyph(
  parts: readonly GlyphPart[],
  boxOf: (gid: number) => Box | undefined,
): { data: Uint8Array; box: Box } | undefined {
  const visible = parts.filter((part) => boxOf(part.gid));
  if (visible.length === 0) return undefined;
  let box: Box = [32767, 32767, -32768, -32768];
  const data: number[] = [];
  const word = (n: number): void => {
    data.push((n >> 8) & 0xff, n & 0xff);
  };
  visible.forEach(({ gid, x, y }, i) => {
    const [x0, y0, x1, y1] = boxOf(gid) as Box;
    box = [Math.min(box[0], x0 + x), Math.min(box[1], y0 + y), Math.max(box[2], x1 + x), Math.max(box[3], y1 + y)];
    const words = !fitsByte(x) || !fitsByte(y);
    word(ARGS_ARE_XY | (words ? ARGS_ARE_WORDS : 0) | (i < visible.length - 1 ? MORE_COMPONENTS : 0));
    word(gid);
    if (words) {
      word(x);
      word(y);
    } else data.push(x & 0xff, y & 0xff);
  });
  const glyph = new Uint8Array(10 + data.length);
  const view = viewOf(glyph);
  view.setInt16(0, -1);
  box.forEach((value, i) => {
    view.setInt16(2 + i * 2, value);
  });
  glyph.set(data, 10);
  return { data: glyph, box };
}

type Box = [number, number, number, number];

/**
 * Adds glyphs made of existing ones to a TrueType font and drops every table
 * PDF does not use. The new glyphs get the IDs from `firstGid` on.
 */
export function addCompositeGlyphs(
  font: Uint8Array,
  composites: readonly CompositeGlyph[],
): { bytes: Uint8Array; firstGid: number; bbox: Box } {
  const source = viewOf(font);
  const tables = new Map<string, Uint8Array>();
  for (let i = 0; i < source.getUint16(4); i++) {
    const record = 12 + i * 16;
    const tag = String.fromCharCode(...font.subarray(record, record + 4));
    if (!KEEP.includes(tag)) continue;
    const offset = source.getUint32(record + 8);
    tables.set(tag, new Uint8Array(font.subarray(offset, offset + source.getUint32(record + 12))));
  }
  const table = (tag: string): Uint8Array => tables.get(tag) as Uint8Array;
  const head = viewOf(table('head'));
  const hhea = viewOf(table('hhea'));
  const maxp = viewOf(table('maxp'));
  const loca = viewOf(table('loca'));
  const hmtx = viewOf(table('hmtx'));
  const glyf = table('glyf');
  const unitsPerEm = head.getUint16(18);
  const firstGid = maxp.getUint16(4);
  const long = head.getInt16(50) === 1;
  const total = firstGid + composites.length;
  const offsets: number[] = [];
  for (let g = 0; g <= firstGid; g++) offsets.push(long ? loca.getUint32(g * 4) : loca.getUint16(g * 2) * 2);

  const boxOf = (gid: number): Box | undefined => {
    const at = offsets[gid] as number;
    if ((offsets[gid + 1] as number) <= at) return undefined;
    const view = new DataView(glyf.buffer, glyf.byteOffset + at, 10);
    return [view.getInt16(2), view.getInt16(4), view.getInt16(6), view.getInt16(8)];
  };

  // Metrics: spelled out for every glyph, because the short form only works
  // when all glyphs at the end share one advance.
  const metricCount = hhea.getUint16(34);
  const metrics = new Uint8Array(total * 4);
  const metricsView = viewOf(metrics);
  for (let g = 0; g < firstGid; g++) {
    metricsView.setUint16(g * 4, hmtx.getUint16(Math.min(g, metricCount - 1) * 4));
    const bearing = g < metricCount ? g * 4 + 2 : metricCount * 4 + (g - metricCount) * 2;
    metricsView.setInt16(g * 4 + 2, hmtx.getInt16(bearing));
  }

  const added: Uint8Array[] = [];
  let end = (offsets[firstGid] as number) + ((offsets[firstGid] as number) & 1);
  // Tables are padded to four bytes, and some fonts leave that out of the length.
  // Anything more is damage, and would reserve up to 4 GB.
  if (end > glyf.length + 4) throw new RangeError('The outlines end after their table');
  offsets[firstGid] = end;
  let mostParts = maxp.getUint16(28);
  composites.forEach(({ parts, width }, i) => {
    const gid = firstGid + i;
    const glyph = compositeGlyph(parts, boxOf);
    const advance = Math.floor((width * unitsPerEm) / 1000 + 0.5);
    metricsView.setUint16(gid * 4, Math.min(advance, 0xffff));
    if (glyph) {
      added.push(glyph.data);
      end += glyph.data.length;
      metricsView.setInt16(gid * 4 + 2, glyph.box[0]);
      mostParts = Math.max(mostParts, parts.length);
      for (const k of [0, 1]) head.setInt16(36 + k * 2, Math.min(head.getInt16(36 + k * 2), glyph.box[k] as number));
      for (const k of [2, 3]) head.setInt16(36 + k * 2, Math.max(head.getInt16(36 + k * 2), glyph.box[k] as number));
    }
    offsets.push(end);
  });

  const outlines = new Uint8Array(end);
  outlines.set(glyf.subarray(0, end));
  let at = offsets[firstGid] as number;
  for (const data of added) {
    outlines.set(data, at);
    at += data.length;
  }

  // The short format stores half offsets, so it needs even ones below 128 KB.
  const short = end < 0x20000 && offsets.every((o) => (o & 1) === 0);
  const index = new Uint8Array(offsets.length * (short ? 2 : 4));
  const indexView = viewOf(index);
  offsets.forEach((offset, g) => {
    if (short) indexView.setUint16(g * 2, offset / 2);
    else indexView.setUint32(g * 4, offset);
  });

  head.setUint32(8, 0);
  head.setInt16(50, short ? 0 : 1);
  hhea.setUint16(34, total);
  const clamp = (n: number): number => Math.min(n, 0xffff);
  // Upper bounds are enough for these limits.
  maxp.setUint16(10, clamp(Math.max(maxp.getUint16(6), maxp.getUint16(10)) * mostParts));
  maxp.setUint16(12, clamp(Math.max(maxp.getUint16(8), maxp.getUint16(12)) * mostParts));
  maxp.setUint16(28, mostParts);
  maxp.setUint16(30, maxp.getUint16(30) + 1);
  maxp.setUint16(4, total);
  tables.set('glyf', outlines).set('loca', index).set('hmtx', metrics);
  const bbox: Box = [head.getInt16(36), head.getInt16(38), head.getInt16(40), head.getInt16(42)];
  return { bytes: buildFont(source.getUint32(0), tables), firstGid, bbox };
}
