// Reads the little of a CFF table that PDF needs: the CID of every glyph in a
// CID-keyed font (Adobe Technical Note 5176).

const OP_CHARSET = 15;
const OP_ROS = 0x0c1e;

/** Reads a CFF INDEX and returns where its items start and end. */
function readIndex(data: Uint8Array, at: number): { items: [number, number][]; end: number } {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const count = view.getUint16(at);
  if (count === 0) return { items: [], end: at + 2 };
  const size = view.getUint8(at + 2);
  if (size < 1 || size > 4) throw new RangeError('bad offset size');
  const offset = (i: number): number => {
    let value = 0;
    for (let k = 0; k < size; k++) value = value * 256 + view.getUint8(at + 3 + i * size + k);
    return value;
  };
  const base = at + 3 + (count + 1) * size - 1;
  const items: [number, number][] = [];
  for (let i = 0; i < count; i++) items.push([base + offset(i), base + offset(i + 1)]);
  return { items, end: base + offset(count) };
}

/** Integer operands per operator; real numbers are skipped, nothing here needs them. */
function readDict(data: Uint8Array): Map<number, number[]> {
  const out = new Map<number, number[]>();
  let operands: number[] = [];
  for (let i = 0; i < data.length; ) {
    const b = data[i++] as number;
    const next = (): number => data[i++] ?? 0;
    if (b <= 21) {
      out.set(b === 12 ? 0x0c00 | next() : b, operands);
      operands = [];
    } else if (b === 28) operands.push((((next() << 8) | next()) << 16) >> 16);
    else if (b === 29) operands.push((next() << 24) | (next() << 16) | (next() << 8) | next());
    else if (b === 30) {
      while (i < data.length && (next() & 0x0f) !== 0x0f);
      operands.push(0);
    } else if (b >= 32 && b <= 246) operands.push(b - 139);
    else if (b >= 247 && b <= 250) operands.push((b - 247) * 256 + next() + 108);
    else if (b >= 251 && b <= 254) operands.push(-(b - 251) * 256 - next() - 108);
  }
  return out;
}

/** The CID of each glyph, or `undefined` when the font is not CID-keyed. */
export function cffCharset(cff: Uint8Array, glyphCount: number): Uint16Array | undefined {
  try {
    const view = new DataView(cff.buffer, cff.byteOffset, cff.byteLength);
    const names = readIndex(cff, view.getUint8(2));
    const [top] = readIndex(cff, names.end).items;
    if (!top) return undefined;
    const dict = readDict(cff.subarray(top[0], top[1]));
    if (!dict.has(OP_ROS)) return undefined;
    const cids = new Uint16Array(glyphCount);
    let at = dict.get(OP_CHARSET)?.[0] ?? 0;
    // Predefined charsets do not exist for CID-keyed fonts; treat them as identity.
    if (at <= 2) return cids.map((_, i) => i);
    const format = view.getUint8(at++);
    for (let gid = 1; gid < glyphCount; ) {
      const first = view.getUint16(at);
      at += 2;
      let left = 0;
      if (format === 1) left = view.getUint8(at++);
      else if (format === 2) {
        left = view.getUint16(at);
        at += 2;
      }
      for (let k = 0; k <= left && gid < glyphCount; k++) cids[gid++] = first + k;
    }
    return cids;
  } catch {
    // The data ends too early: the reads are all bounds-checked.
    return undefined;
  }
}
