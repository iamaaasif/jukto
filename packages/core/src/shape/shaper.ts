import type { Font } from '../fonts/font.ts';
import type { TextRun } from '../itemize/itemize.ts';
import type { Feature, Glyph, HarfBuzz } from '../wasm/harfbuzz.ts';
import { LruCache } from './cache.ts';

// Scripts whose letters join, so neighbouring runs change the shapes.
export const JOINING = new Set('Adlm Arab Chrs Mand Mani Mong Nkoo Ougr Phag Phlp Rohg Sogd Syrc'.split(' '));
/** Room in the cache for each text, in glyphs: enough for a few words. */
const GLYPHS_PER_TEXT = 64;
/** How far HarfBuzz looks outside a run for joining context. */
export const CONTEXT = 5;

/** Shapes runs and remembers the result; positions are size-independent. */
export class Shaper {
  readonly #hb: HarfBuzz;
  readonly #cache: LruCache<readonly Glyph[]>;
  readonly #ids = new Map<Font, number>();
  #nextId = 0;

  constructor(hb: HarfBuzz, cacheSize: number) {
    this.#hb = hb;
    this.#cache = new LruCache(cacheSize, cacheSize * GLYPHS_PER_TEXT);
  }

  /** Glyphs in visual order with clusters as offsets into `text`. */
  shape(text: string, run: TextRun<Font>, language: string, features: readonly Feature[]): readonly Glyph[] {
    const joins = JOINING.has(run.script);
    const from = joins ? Math.max(0, run.start - CONTEXT) : run.start;
    const to = joins ? Math.min(text.length, run.end + CONTEXT) : run.end;
    const slice = text.slice(from, to);
    let id = this.#ids.get(run.font);
    if (id === undefined) {
      id = this.#nextId++;
      this.#ids.set(run.font, id);
    }
    const rtl = (run.level & 1) === 1;
    const settings = features.map((f) => f.tag + f.value).join(',');
    const key = [id, run.script, rtl ? 1 : 0, language, settings, run.start - from, to - run.end, slice].join('\u0001');

    let glyphs = this.#cache.get(key);
    if (!glyphs) {
      glyphs = this.#hb.shape(run.font.native, {
        text: slice,
        start: run.start - from,
        end: run.end - from,
        script: run.script,
        language,
        rtl,
        features,
      });
      this.#cache.set(key, glyphs, glyphs.length);
    }
    return from === 0 ? glyphs : glyphs.map((g) => ({ ...g, cluster: g.cluster + from }));
  }

  /** What the cache has for the font is never found again, and makes room for others in time. */
  forget(font: Font): void {
    this.#ids.delete(font);
  }

  clear(): void {
    this.#ids.clear();
    this.#cache.clear();
  }
}
