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
