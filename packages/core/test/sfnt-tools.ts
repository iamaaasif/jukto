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
