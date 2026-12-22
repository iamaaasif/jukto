import {
  EXTENSION_RANGES,
  EXTENSION_SETS,
  LINKER_RANGES,
  SCRIPT_RANGES,
  SCRIPT_TAGS,
} from './unicode-data.generated.ts';

/** Sorted, non-overlapping code point ranges with a small number attached. */
class RangeTable {
  readonly #starts: Uint32Array;
  readonly #ends: Uint32Array;
  readonly #values: Uint8Array;
  #last = 0;

  constructor(encoded: string) {
    const rows = encoded.split(';');
    this.#starts = new Uint32Array(rows.length);
    this.#ends = new Uint32Array(rows.length);
    this.#values = new Uint8Array(rows.length);
    let at = 0;
    rows.forEach((row, i) => {
      const [gap = 0, length = 0, value = 0] = row.split(',').map((n) => Number.parseInt(n, 36));
      this.#starts[i] = at + gap;
      at = this.#ends[i] = at + gap + length;
      this.#values[i] = value;
    });
  }

  /** The value for a code point, or -1 outside every range. */
  get(cp: number): number {
    // Text stays inside one block most of the time.
    const last = this.#last;
    if (cp >= (this.#starts[last] as number) && cp <= (this.#ends[last] as number)) return this.#values[last] as number;
    let low = 0;
    let high = this.#starts.length - 1;
    while (low <= high) {
      const mid = (low + high) >> 1;
      if (cp < (this.#starts[mid] as number)) high = mid - 1;
      else if (cp > (this.#ends[mid] as number)) low = mid + 1;
      else {
        this.#last = mid;
        return this.#values[mid] as number;
      }
    }
    return -1;
  }
}

const TAGS = SCRIPT_TAGS.split(' ');
const scripts = new RangeTable(SCRIPT_RANGES);
const extensions = new RangeTable(EXTENSION_RANGES);
const extensionSets = EXTENSION_SETS.split(' ').map(
  (set) => new Set(set.split('.').map((i) => TAGS[Number(i)] as string)),
);
const linkers = new RangeTable(LINKER_RANGES);

/** Tag of characters shared between scripts: digits, punctuation, marks. */
export const COMMON = 'Zyyy';

/** ISO 15924 tag of a code point; Common and Inherited both give `Zyyy`. */
export function scriptOf(cp: number): string {
  const i = scripts.get(cp);
  return i < 0 ? COMMON : (TAGS[i] as string);
}

/** Scripts a shared character is used with, when Unicode limits them. */
export function scriptExtensions(cp: number): ReadonlySet<string> | undefined {
  const i = extensions.get(cp);
  return i < 0 ? undefined : extensionSets[i];
}

const MARK = /^\p{M}$/u;

/** Characters that never start a new cluster. */
const isExtender = (cp: number): boolean =>
  cp >= 0x300 &&
  (cp === 0x200c || cp === 0x200d || (cp >= 0x1f3fb && cp <= 0x1f3ff) || MARK.test(String.fromCodePoint(cp)));

/**
 * UTF-16 offsets where a user-perceived character starts. Marks, joiners and
 * consonants joined by a virama (ক্ষু) stay with what comes before them.
 */
export function splitClusters(text: string): number[] {
  const starts: number[] = [];
  let joinNext = false;
  for (let i = 0; i < text.length; ) {
    const cp = text.codePointAt(i) as number;
    const extender = isExtender(cp);
    if (i === 0 || !(extender || (joinNext && scriptOf(cp) !== COMMON))) starts.push(i);
    if (linkers.get(cp) >= 0 || cp === 0x200d) joinNext = true;
    else if (!extender) joinNext = false;
    i += cp > 0xffff ? 2 : 1;
  }
  return starts;
}
