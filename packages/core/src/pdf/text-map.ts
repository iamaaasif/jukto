// Which characters each glyph stands for. A PDF reader without ActualText
// support rebuilds the text from these, glyph by glyph.

const INVISIBLE = /^\p{Cf}$/u;

/** Characters that must stay together; joiners never stand alone. */
function units(text: string): string[] {
  const out: string[] = [];
  let lead = '';
  for (const char of text) {
    if (!INVISIBLE.test(char)) {
      out.push(lead + char);
      lead = '';
    } else if (out.length > 0) out[out.length - 1] += char;
    else lead += char;
  }
  if (lead) out.push(lead);
  return out;
}

/** Neighbouring glyphs that HarfBuzz built from the same characters. */
export interface Cluster {
  /** Glyph range. */
  readonly first: number;
  readonly last: number;
  /** Text range. */
  readonly from: number;
  readonly to: number;
}

/** The clusters of a run in reading order, together covering all of its text. */
export function clustersOf(
  glyphs: readonly { readonly cluster: number }[],
  start: number,
  end: number,
  rtl: boolean,
): Cluster[] {
  const count = glyphs.length;
  const at = (i: number): number => (rtl ? count - 1 - i : i);
  const clusterAt = (i: number): number => (glyphs[at(i)] as { cluster: number }).cluster;
  const out: Cluster[] = [];
  for (let i = 0; i < count; ) {
    let next = i + 1;
    while (next < count && clusterAt(next) === clusterAt(i)) next++;
    const [a, b] = [at(i), at(next - 1)];
    out.push({
      first: Math.min(a, b),
      last: Math.max(a, b),
      // Characters that left no glyph belong to the cluster before them.
      from: i === 0 ? start : clusterAt(i),
      to: next < count ? clusterAt(next) : end,
    });
    i = next;
  }
  return out;
}

/**
 * Shares the text of every cluster between its glyphs, so that reading the
 * glyphs in order gives the original text. The first glyph takes what is left
 * over; when a cluster has more glyphs than characters (মো is three glyphs),
 * the last glyphs get an empty string.
 */
export function glyphTexts(
  glyphs: readonly { readonly cluster: number }[],
  text: string,
  start: number,
  end: number,
  rtl: boolean,
): string[] {
  const out: string[] = new Array(glyphs.length).fill('');
  for (const { first, last, from, to } of clustersOf(glyphs, start, end, rtl)) {
    const parts = units(text.slice(from, to));
    const extra = Math.max(0, parts.length - (last - first + 1));
    for (let k = 0; first + k <= last; k++) {
      out[rtl ? last - k : first + k] = k === 0 ? parts.slice(0, extra + 1).join('') : (parts[extra + k] ?? '');
    }
  }
  return out;
}
