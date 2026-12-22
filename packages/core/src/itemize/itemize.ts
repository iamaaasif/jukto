import bidiFactory from 'bidi-js';
import { COMMON, scriptExtensions, scriptOf, splitClusters } from './script.ts';

export interface ItemizeFont {
  has(codePoint: number): boolean;
}

/** Text with one font, script and direction, in logical order. */
export interface TextRun<F extends ItemizeFont = ItemizeFont> {
  readonly start: number;
  readonly end: number;
  readonly font: F;
  /** ISO 15924 tag. */
  readonly script: string;
  /** Bidi embedding level; odd means right to left. */
  readonly level: number;
}

export interface Itemized<F extends ItemizeFont = ItemizeFont> {
  readonly runs: TextRun<F>[];
  readonly baseLevel: number;
  /** Offsets where a user-perceived character starts. */
  readonly clusters: number[];
  /** Code points no font covers, each listed once. */
  readonly missing: number[];
}

/** Direction of a paragraph. `auto` takes it from the first strong character. */
export type Direction = 'auto' | 'ltr' | 'rtl';

const RTL = /[\u0590-\u08ff\u200f\u202b\u202e\u2067\ufb1d-\ufdff\ufe70-\ufeff\u{10800}-\u{10fff}\u{1e800}-\u{1efff}]/u;
// Characters that draw nothing, so a font without them is not missing a glyph.
const INVISIBLE = /^[\p{Default_Ignorable_Code_Point}\p{Cc}]$/u;
const SPACE = /^\p{Zs}$/u;

/** Whether a font can show a character. HarfBuzz makes all spaces from U+0020, and U+2011 from U+2010. */
const shows = (font: ItemizeFont, cp: number): boolean =>
  font.has(cp) ||
  (cp === 0x2011 && font.has(0x2010)) ||
  (cp !== 0x20 && font.has(0x20) && SPACE.test(String.fromCodePoint(cp)));

const showsAll = (font: ItemizeFont, codePoints: readonly number[]): boolean =>
  codePoints.every((cp) => shows(font, cp));

/** The same characters with accents joined to their letters, and taken apart. */
const otherForms = (codePoints: readonly number[]): number[][] =>
  ['NFC', 'NFD'].map((form) =>
    Array.from(String.fromCodePoint(...codePoints).normalize(form), (c) => c.codePointAt(0) as number),
  );

let bidi: ReturnType<typeof bidiFactory> | undefined;

function levelsOf(text: string, direction: Direction): { levels?: Uint8Array; baseLevel: number } {
  if (direction !== 'rtl' && !RTL.test(text)) return { baseLevel: 0 };
  bidi ??= bidiFactory();
  const { levels, paragraphs } = bidi.getEmbeddingLevels(text, direction === 'auto' ? undefined : direction);
  return { levels, baseLevel: paragraphs[0]?.level ?? (direction === 'rtl' ? 1 : 0) };
}

/** Direction of a paragraph, from its first strong character. */
export const textDirection = (text: string): 'ltr' | 'rtl' => (levelsOf(text, 'auto').baseLevel & 1 ? 'rtl' : 'ltr');

/** Script per character, with shared characters resolved from their neighbours. */
function resolveScripts(text: string): string[] {
  const out: string[] = new Array(text.length);
  let current = COMMON;
  let pending = 0;
  for (let i = 0; i < text.length; ) {
    const cp = text.codePointAt(i) as number;
    const size = cp > 0xffff ? 2 : 1;
    let script = scriptOf(cp);
    if (script === COMMON) {
      const allowed = current === COMMON ? undefined : scriptExtensions(cp);
      // A danda after a Latin word still belongs to an Indic script.
      script = allowed && !allowed.has(current) ? ([...allowed][0] as string) : current;
    } else {
      // Leading shared characters take the first real script.
      for (; pending < i; pending++) if (out[pending] === COMMON) out[pending] = script;
      current = script;
    }
    if (current !== COMMON) pending = i + size;
    for (let k = 0; k < size; k++) out[i + k] = script;
    i += size;
  }
  return out;
}

/**
 * Splits one paragraph into runs that can each be shaped with a single font,
 * script and direction.
 */
export function itemize<F extends ItemizeFont>(text: string, fonts: readonly F[], direction: Direction): Itemized<F> {
  const { levels, baseLevel } = levelsOf(text, direction);
  const scripts = resolveScripts(text);
  const clusters = splitClusters(text);
  const missing = new Set<number>();
  const primary = fonts[0] as F;
  const runs: { start: number; end: number; font: F; script: string; level: number }[] = [];
  let previousFont: F | undefined;

  clusters.forEach((start, index) => {
    const end = clusters[index + 1] ?? text.length;
    const visible: number[] = [];
    for (let i = start; i < end; ) {
      const cp = text.codePointAt(i) as number;
      if (!INVISIBLE.test(String.fromCodePoint(cp))) visible.push(cp);
      i += cp > 0xffff ? 2 : 1;
    }
    let font: F | undefined;
    const isSpace = visible.length === 1 && SPACE.test(String.fromCodePoint(visible[0] as number));
    // Invisible characters and spaces do not justify a font switch.
    if (previousFont && (visible.length === 0 || (isSpace && shows(previousFont, visible[0] as number))))
      font = previousFont;
    // HarfBuzz joins a letter and its accent, or takes them apart, as the font needs.
    let forms: number[][] | undefined;
    font ??= fonts.find((f) => {
      if (showsAll(f, visible)) return true;
      forms ??= otherForms(visible);
      return forms.some((form) => showsAll(f, form));
    });
    if (!font) {
      font = fonts.find((f) => shows(f, visible[0] as number)) ?? primary;
      for (const cp of visible) if (!shows(font, cp)) missing.add(cp);
    }
    previousFont = font;

    const level = levels ? (levels[start] as number) : 0;
    const script = scripts[start] as string;
    const last = runs[runs.length - 1];
    if (last && last.font === font && last.script === script && last.level === level) last.end = end;
    else runs.push({ start, end, font, script, level });
  });
  return { runs, baseLevel, clusters, missing: [...missing] };
}
