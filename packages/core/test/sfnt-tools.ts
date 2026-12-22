/** Small helpers that edit font files for tests. */

const viewOf = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);
const tagAt = (b: Uint8Array, o: number) => String.fromCharCode(...b.subarray(o, o + 4));

export function patchTable(font: Uint8Array, tag: string, edit: (view: DataView) => void): Uint8Array {
  const out = font.slice();
  const view = viewOf(out);
  for (let i = 0; i < view.getUint16(4); i++) {
    const rec = 12 + i * 16;
    if (tagAt(out, rec) !== tag) continue;
    edit(new DataView(out.buffer, view.getUint32(rec + 8), view.getUint32(rec + 12)));
    return out;
  }
  throw new Error(`no ${tag} table`);
}

export function toCollection(fonts: Uint8Array[]): Uint8Array {
  const header = 12 + fonts.length * 4;
  const out = new Uint8Array(header + fonts.reduce((n, f) => n + f.length + 3, 0));
  const view = viewOf(out);
  out.set(new TextEncoder().encode('ttcf'));
  view.setUint32(4, 0x00010000);
  view.setUint32(8, fonts.length);
  let at = (header + 3) & ~3;
  fonts.forEach((font, i) => {
    out.set(font, at);
    view.setUint32(12 + i * 4, at);
    for (let t = 0; t < viewOf(font).getUint16(4); t++) {
      const rec = at + 12 + t * 16 + 8;
      view.setUint32(rec, view.getUint32(rec) + at);
    }
    at = (at + font.length + 3) & ~3;
  });
  return out.subarray(0, at).slice();
}

/** The metrics and outlines of a TrueType font, read without HarfBuzz. */
export const readTrueType = (font: Uint8Array) => {
  const v = new DataView(font.buffer, font.byteOffset, font.byteLength);
  const t: Record<string, DataView> = {};
  for (let i = 0; i < v.getUint16(4); i++) {
    const r = 12 + i * 16;
    t[String.fromCharCode(...font.subarray(r, r + 4))] = new DataView(
      font.buffer,
      font.byteOffset + v.getUint32(r + 8),
      v.getUint32(r + 12),
    );
  }
  const count = t.maxp!.getUint16(4);
  const long = t.head!.getInt16(50) === 1;
  const loca = (g: number) => (long ? t.loca!.getUint32(g * 4) : t.loca!.getUint16(g * 2) * 2);
  const hMetrics = t.hhea!.getUint16(34);
  return {
    t,
    count,
    length: (g: number) => loca(g + 1) - loca(g),
    glyph: (g: number) =>
      loca(g + 1) > loca(g)
        ? new DataView(t.glyf!.buffer, t.glyf!.byteOffset + loca(g), loca(g + 1) - loca(g))
        : undefined,
    advance: (g: number) => t.hmtx!.getUint16(Math.min(g, hMetrics - 1) * 4),
    lsb: (g: number) =>
      g < hMetrics ? t.hmtx!.getInt16(g * 4 + 2) : t.hmtx!.getInt16(hMetrics * 4 + (g - hMetrics) * 2),
  };
};

/** Puts tables in place of others, or adds them, and leaves out the ones given as `undefined`. */
export function withTables(font: Uint8Array, changes: Record<string, Uint8Array | undefined>): Uint8Array {
  const view = viewOf(font);
  const tables = new Map<string, Uint8Array>();
  for (let i = 0; i < view.getUint16(4); i++) {
    const rec = 12 + i * 16;
    const start = view.getUint32(rec + 8);
    tables.set(tagAt(font, rec), font.subarray(start, start + view.getUint32(rec + 12)));
  }
  for (const [tag, table] of Object.entries(changes)) {
    if (table) tables.set(tag, table);
    else tables.delete(tag);
  }
  const entries = [...tables].sort(([a], [b]) => (a < b ? -1 : 1));
  let at = 12 + entries.length * 16;
  const out = new Uint8Array(entries.reduce((n, [, t]) => n + ((t.length + 3) & ~3), at));
  const target = viewOf(out);
  out.set(font.subarray(0, 12));
  target.setUint16(4, entries.length);
  entries.forEach(([tag, table], i) => {
    const rec = 12 + i * 16;
    out.set(new TextEncoder().encode(tag), rec);
    target.setUint32(rec + 8, at);
    target.setUint32(rec + 12, table.length);
    out.set(table, at);
    at += (table.length + 3) & ~3;
  });
  return out;
}

const u16 = (...values: number[]): Uint8Array => {
  const out = new Uint8Array(values.length * 2);
  values.forEach((value, i) => {
    viewOf(out).setUint16(i * 2, value);
  });
  return out;
};
const join = (...parts: Uint8Array[]): Uint8Array => new Uint8Array(parts.flatMap((part) => [...part]));

/** A font whose `ccmp` feature turns one glyph into `count` of the same, `rounds` times over. */
export function multiplying(font: Uint8Array, glyph: number, count: number, rounds = 1): Uint8Array {
  const each = Array.from({ length: rounds }, (_, i) => i);
  const sequence = u16(count, ...new Array<number>(count).fill(glyph));
  const lookup = join(u16(2, 0, 1, 8), u16(1, 8, 1, 14), u16(1, 1, glyph), sequence);
  const lookups = join(u16(rounds, ...each.map((i) => 2 + rounds * 2 + i * lookup.length)), ...each.map(() => lookup));
  const text = (tag: string) => new TextEncoder().encode(tag);
  const scripts = join(u16(1), text('DFLT'), u16(8), u16(4, 0), u16(0, 0xffff, 1, 0));
  const features = join(u16(1), text('ccmp'), u16(8), u16(0, rounds, ...each));
  const header = u16(1, 0, 10, 10 + scripts.length, 10 + scripts.length + features.length);
  return withTables(font, {
    GSUB: join(header, scripts, features, lookups),
    GPOS: undefined,
    GDEF: undefined,
    kern: undefined,
  });
}
