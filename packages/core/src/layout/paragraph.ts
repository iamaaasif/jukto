import { LineBreaker } from 'linebreak';
import type { Font } from '../fonts/font.ts';
import { itemize, type TextRun } from '../itemize/itemize.ts';
import { CONTEXT, JOINING, type Shaper } from '../shape/shaper.ts';
import type { ShapedLine, ShapedRun } from '../types.ts';
import type { Glyph } from '../wasm/harfbuzz.ts';
import type { ResolvedOptions } from './options.ts';

/** Absorbs floating-point noise when comparing widths. */
const EPSILON = 1e-6;
// UAX #14 leaves these scripts to a dictionary: they put no spaces between words.
const DICTIONARY_LANGUAGE: Record<string, string> = { Thai: 'th', Laoo: 'lo', Khmr: 'km', Mymr: 'my' };

const isSpace = (code: number): boolean => code === 0x20 || code === 0xa0;
/** Spaces that vanish at a line end; a no-break space does not. */
const isTrimmed = (code: number): boolean =>
  code === 0x20 || code === 0x1680 || (code >= 0x2000 && code <= 0x200a && code !== 0x2007) || code === 0x3000;

const SOFT_HYPHEN = 0xad;

/** The first index for which `test` is true; it must stay true from there on. */
function firstWhere(length: number, test: (index: number) => boolean): number {
  let low = 0;
  let high = length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (test(middle)) high = middle;
    else low = middle + 1;
  }
  return low;
}

/** The glyphs of a part of a run. Clusters rise from left to right, or fall if the run is right-to-left. */
function glyphsBetween(run: LogicalRun, from: number, to: number): readonly Glyph[] {
  const { glyphs } = run;
  const cluster = (i: number): number => (glyphs[i] as Glyph).cluster;
  if ((run.level & 1) === 0) {
    const first = firstWhere(glyphs.length, (i) => cluster(i) >= from);
    return glyphs.slice(
      first,
      firstWhere(glyphs.length, (i) => cluster(i) >= to),
    );
  }
  const first = firstWhere(glyphs.length, (i) => cluster(i) < to);
  return glyphs.slice(
    first,
    firstWhere(glyphs.length, (i) => cluster(i) < from),
  );
}

interface LogicalRun extends TextRun<Font> {
  readonly glyphs: readonly Glyph[];
}

/** One paragraph, shaped once and then cut into lines. */
export class Paragraph {
  readonly baseLevel: number;
  readonly missing: readonly number[];
  readonly #text: string;
  readonly #options: ResolvedOptions;
  readonly #shaper: Shaper;
  readonly #runs: LogicalRun[];
  /** 1 where a line may be cut, if nothing better exists. */
  readonly #cut: Uint8Array;
  /** 1 where cutting changes the shapes on either side. */
  readonly #unsafe: Uint8Array;
  /** Shaped width of the text before each offset, in points. */
  readonly #before: Float64Array;
  /** How many letter-spaced clusters start before each offset. */
  readonly #spaced: Int32Array;

  constructor(text: string, fonts: readonly Font[], options: ResolvedOptions, shaper: Shaper) {
    this.#text = text;
    this.#options = options;
    this.#shaper = shaper;
    const items = itemize(text, fonts, options.direction);
    this.baseLevel = items.baseLevel;
    this.missing = items.missing;
    this.#runs = items.runs.map((run) => ({ ...run, glyphs: this.#shape(run) }));

    const n = text.length;
    const advance = new Float64Array(n + 1);
    const glyphStart = new Uint8Array(n + 1);
    this.#unsafe = new Uint8Array(n + 1);
    for (const run of this.#runs) {
      const scale = options.size / run.font.unitsPerEm;
      glyphStart[run.start] = 1;
      for (const g of run.glyphs) {
        advance[g.cluster] = (advance[g.cluster] as number) + g.xAdvance * scale;
        glyphStart[g.cluster] = 1;
        if (g.unsafeToBreak) this.#unsafe[g.cluster] = 1;
      }
    }
    this.#cut = new Uint8Array(n + 1);
    for (const start of items.clusters) this.#cut[start] = glyphStart[start] as number;
    this.#cut[n] = 1;

    this.#before = new Float64Array(n + 1);
    this.#spaced = new Int32Array(n + 1);
    for (let i = 0; i < n; i++) this.#before[i + 1] = (this.#before[i] as number) + (advance[i] as number);
    if (options.letterSpacing !== 0) {
      for (const run of this.#runs) {
        if (JOINING.has(run.script)) continue;
        for (let i = run.start; i < run.end; i++) this.#spaced[i + 1] = this.#cut[i] as number;
      }
      for (let i = 0; i < n; i++) this.#spaced[i + 1] = (this.#spaced[i] as number) + (this.#spaced[i + 1] as number);
    }
  }

  #shape(run: TextRun<Font>, text = this.#text): readonly Glyph[] {
    const { language, features, wordSpacing, size } = this.#options;
    const glyphs = this.#shaper.shape(text, run, language, features);
    if (wordSpacing === 0) return glyphs;
    const extra = (wordSpacing * run.font.unitsPerEm) / size;
    return glyphs.map((g, i) =>
      isSpace(text.charCodeAt(g.cluster)) && glyphs[i - 1]?.cluster !== g.cluster
        ? { ...g, xAdvance: g.xAdvance + extra }
        : g,
    );
  }

  /** The glyphs of a part of a run whose last character is a soft hyphen, with a hyphen in its place. */
  #hyphenated(run: LogicalRun, from: number, to: number): readonly Glyph[] | undefined {
    const hyphen = [0x2010, 0x2d].find((cp) => run.font.has(cp));
    if (hyphen === undefined) return undefined;
    const lead = Math.max(0, from - CONTEXT);
    const text = this.#text.slice(lead, to - 1) + String.fromCharCode(hyphen);
    const glyphs = this.#shape({ ...run, start: from - lead, end: to - lead }, text);
    return glyphs.map((g) => ({ ...g, cluster: g.cluster + lead }));
  }

  #trimEnd(start: number, end: number): number {
    while (end > start && isTrimmed(this.#text.charCodeAt(end - 1))) end--;
    return end;
  }

  #width(start: number, end: number): number {
    const text = (this.#before[end] as number) - (this.#before[start] as number);
    if (this.#options.letterSpacing === 0 || end <= start) return text;
    let last = end - 1;
    while (last > start && !this.#cut[last]) last--;
    return text + ((this.#spaced[last] as number) - (this.#spaced[start] as number)) * this.#options.letterSpacing;
  }

  #breaks(): number[] {
    const text = this.#text;
    const found = new Set<number>([text.length]);
    const breaker = new LineBreaker(text);
    for (let b = breaker.nextBreak(); b; b = breaker.nextBreak()) found.add(b.position);
    for (const run of this.#runs) {
      const language = DICTIONARY_LANGUAGE[run.script];
      if (!language || typeof Intl === 'undefined' || !Intl.Segmenter) continue;
      const words = new Intl.Segmenter(language, { granularity: 'word' });
      for (const word of words.segment(text.slice(run.start, run.end))) found.add(run.start + word.index);
    }
    found.delete(0);
    return [...found].filter((at) => this.#cut[at]).sort((a, b) => a - b);
  }

  /** The whole paragraph on one line. */
  single(): ShapedLine {
    return this.#line(0, this.#text.length);
  }

  /** Greedy wrapping; lines never split a cluster. */
  wrap(maxWidth: number): ShapedLine[] {
    const text = this.#text;
    if (this.#width(0, this.#trimEnd(0, text.length)) <= maxWidth + EPSILON)
      return [this.#fit(0, [text.length], maxWidth).line];
    const breaks = this.#breaks();
    const lines: ShapedLine[] = [];
    let start = 0;
    let next = 0;
    while (start < text.length) {
      const fits: number[] = [];
      while (
        next < breaks.length &&
        this.#width(start, this.#trimEnd(start, breaks[next] as number)) <= maxWidth + EPSILON
      ) {
        fits.push(breaks[next++] as number);
      }
      if (fits.length === 0) {
        // One word is wider than the box: cut at the last cluster that fits.
        const limit = breaks[next] as number;
        for (let at = start + 1; at < limit; at++) {
          if (!this.#cut[at]) continue;
          if (fits.length > 0 && this.#width(start, at) > maxWidth + EPSILON) break;
          fits.push(at);
        }
        if (fits.length === 0) fits.push(limit);
      }
      const { line, end } = this.#fit(start, fits, maxWidth);
      lines.push(line);
      start = end;
      while (next > 0 && (breaks[next - 1] as number) > start) next--;
      while (next < breaks.length && (breaks[next] as number) <= start) next++;
    }
    return lines;
  }

  /** Builds the longest line that still fits after reshaping at its ends. */
  #fit(start: number, ends: readonly number[], maxWidth: number): { line: ShapedLine; end: number } {
    for (let i = ends.length - 1; ; i--) {
      const end = ends[i] as number;
      const trimmed = this.#trimEnd(start, end);
      const hyphen = trimmed === end && end < this.#text.length && this.#text.charCodeAt(end - 1) === SOFT_HYPHEN;
      const line = this.#line(start, trimmed, hyphen);
      if (i === 0 || line.width <= maxWidth + EPSILON) return { line, end };
    }
  }

  #line(start: number, end: number, hyphen = false): ShapedLine {
    const text = this.#text.slice(start, end);
    const { size, letterSpacing } = this.#options;
    const runs: (ShapedRun & { level: number })[] = [];
    const first = firstWhere(this.#runs.length, (i) => (this.#runs[i] as LogicalRun).end > start);
    for (let i = first; i < this.#runs.length && (this.#runs[i] as LogicalRun).start < end; i++) {
      const run = this.#runs[i] as LogicalRun;
      const from = Math.max(run.start, start);
      const to = Math.min(run.end, end);
      const whole = from === run.start && to === run.end;
      const reshape = !whole && ((from > run.start && this.#unsafe[from]) || (to < run.end && this.#unsafe[to]));
      const source =
        (hyphen && to === end ? this.#hyphenated(run, from, to) : undefined) ??
        (reshape ? this.#shape({ ...run, start: from, end: to }) : glyphsBetween(run, from, to));
      const glyphs = source.map((g) => ({ ...g, cluster: g.cluster - start }));
      runs.push({
        font: run.font,
        start: from - start,
        end: to - start,
        script: run.script,
        rtl: (run.level & 1) === 1,
        level: run.level,
        glyphs,
      });
    }
    const visual = reorder(runs);
    if (letterSpacing !== 0) this.#spaceLetters(visual, start);
    let width = 0;
    for (const run of visual) for (const g of run.glyphs) width += (g.xAdvance * size) / run.font.unitsPerEm;
    return { text, runs: visual, width, missing: this.missing };
  }

  /** Widens the last glyph of every cluster except the line's last one. */
  #spaceLetters(runs: ShapedRun[], start: number): void {
    const { size, letterSpacing } = this.#options;
    const clusterOf = (at: number): number => {
      while (at > 0 && !this.#cut[at]) at--;
      return at;
    };
    let pending: (() => void) | undefined;
    for (const run of runs) {
      const glyphs = run.glyphs as readonly { cluster: number; xAdvance: number }[];
      const extra = JOINING.has(run.script) ? 0 : (letterSpacing * run.font.unitsPerEm) / size;
      glyphs.forEach((glyph, i) => {
        pending?.();
        pending = undefined;
        const next = glyphs[i + 1];
        if (next && clusterOf(next.cluster + start) === clusterOf(glyph.cluster + start)) return;
        pending = () => {
          glyph.xAdvance += extra;
        };
      });
    }
  }
}

/** Rule L2 of the bidirectional algorithm, applied to whole runs. */
function reorder<R extends { level: number }>(runs: R[]): R[] {
  let highest = 0;
  let lowestOdd = Number.POSITIVE_INFINITY;
  for (const { level } of runs) {
    highest = Math.max(highest, level);
    if (level & 1) lowestOdd = Math.min(lowestOdd, level);
  }
  const out = [...runs];
  for (let level = highest; level >= lowestOdd; level--) {
    for (let i = 0; i < out.length; i++) {
      if ((out[i] as R).level < level) continue;
      let end = i;
      while (end < out.length && (out[end] as R).level >= level) end++;
      out.splice(i, end - i, ...out.slice(i, end).reverse());
      i = end;
    }
  }
  return out;
}

/** Widens the spaces of a line so that it fills `target` points. */
export function justify(line: ShapedLine, target: number, size: number): ShapedLine {
  const spaces: { glyph: { xAdvance: number }; upem: number }[] = [];
  const runs = line.runs.map((run) => {
    const glyphs = run.glyphs.map((g) => ({ ...g }));
    for (const g of glyphs) {
      if (isSpace(line.text.charCodeAt(g.cluster))) spaces.push({ glyph: g, upem: run.font.unitsPerEm });
    }
    return { ...run, glyphs };
  });
  const gap = target - line.width;
  if (spaces.length === 0 || gap <= 0) return line;
  for (const { glyph, upem } of spaces) glyph.xAdvance += ((gap / spaces.length) * upem) / size;
  return { ...line, runs, width: target };
}
