const viewOf = (b: Uint8Array): DataView => new DataView(b.buffer, b.byteOffset, b.byteLength);

/** Tags of the tables in a single-face font file. */
export function tableTags(font: Uint8Array): Set<string> {
  const tags = new Set<string>();
  if (font.length < 12) return tags;
  const count = viewOf(font).getUint16(4);
  for (let at = 12; at + 16 <= font.length && tags.size < count; at += 16) {
    tags.add(String.fromCharCode(...font.subarray(at, at + 4)));
  }
  return tags;
}

/** The bytes of one table in a single-face font file. */
export function tableOf(font: Uint8Array, tag: string): Uint8Array | undefined {
  const view = viewOf(font);
  for (let i = 0; i < view.getUint16(4); i++) {
    const record = 12 + i * 16;
    if (String.fromCharCode(...font.subarray(record, record + 4)) !== tag) continue;
    const start = view.getUint32(record + 8);
    return new Uint8Array(font.subarray(start, start + view.getUint32(record + 12)));
  }
  return undefined;
}

/** Copies one face of a `.ttc` into a file of its own; other files pass through. */
export function extractFace(bytes: Uint8Array, index: number): Uint8Array {
  if (String.fromCharCode(...bytes.subarray(0, 4)) !== 'ttcf') return bytes;
  const source = viewOf(bytes);
  const directory = source.getUint32(12 + index * 4);
  const count = source.getUint16(directory + 4);
  const headerSize = 12 + count * 16;
  let size = headerSize;
  for (let i = 0; i < count; i++) size += (source.getUint32(directory + 12 + i * 16 + 12) + 3) & ~3;

  const out = new Uint8Array(size);
  const target = viewOf(out);
  out.set(bytes.subarray(directory, directory + headerSize));
  let at = headerSize;
  for (let i = 0; i < count; i++) {
    const record = 12 + i * 16;
    const offset = source.getUint32(directory + record + 8);
    const length = source.getUint32(directory + record + 12);
    out.set(bytes.subarray(offset, offset + length), at);
    target.setUint32(record + 8, at);
    at = (at + length + 3) & ~3;
  }
  return out;
}
