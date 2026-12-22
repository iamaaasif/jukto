import type { FontHandle } from './fonts/font.ts';
import type { Direction } from './itemize/itemize.ts';
import type { Glyph } from './wasm/harfbuzz.ts';
import type { WasmSource } from './wasm/source.ts';

/** Options of {@link createJukto}. */
export interface JuktoOptions {
  /** HarfBuzz shaping binary. Defaults to the file next to this package. */
  wasm?: WasmSource;
  /** HarfBuzz subsetting binary, loaded on the first `finalize()`. */
  subsetWasm?: WasmSource;
  /** How many shaped runs to remember. Default 2048; 0 turns the cache off. */
  cacheSize?: number;
  /** Protection against input that is too large. */
  limits?: {
    /** Largest font file accepted, in bytes. Default 30 MB. */
    maxFontBytes?: number;
    /** Longest text accepted by one call, in UTF-16 units. Default 1,000,000. */
    maxTextLength?: number;
  };
  /** Receives notices that are not errors. Defaults to `console.warn`. */
  onWarning?: (message: string) => void;
}

/** Options of {@link Jukto.registerFont}. */
export interface RegisterFontOptions {
  /** Which face of a `.ttc` collection to use. Default 0. */
  index?: number;
  /** Use this font for characters the requested fonts do not have. */
  fallback?: boolean;
}

/** How text looks. */
export interface ShapeOptions {
  /** Primary font, then explicit fallbacks. */
  font: string | readonly string[];
  /** Size in points. */
  size: number;
  /** OpenType features by tag, for example `{ kern: false, ss01: true }`. */
  features?: Readonly<Record<string, boolean | number>>;
  /** BCP 47 language, for example `bn`, `hi` or `ar`. */
  language?: string;
  /** Paragraph direction. Default `auto`, from the first strong character. */
  direction?: Direction;
  /** Extra space between clusters, in points. Ignored in joined scripts. */
  letterSpacing?: number;
  /** Extra width for each space, in points. */
  wordSpacing?: number;
}

/** Position of lines in their box. `start` and `end` follow the direction of the paragraph. */
export type Align = 'left' | 'center' | 'right' | 'justify' | 'start' | 'end';

/** How text looks and how it is broken into lines. */
export interface LayoutOptions extends ShapeOptions {
  /** Wrap lines to this width, in points. */
  maxWidth?: number;
  /** Default `start`: left for left-to-right text, right for right-to-left. */
  align?: Align;
  /** With `justify`, stretch the last line of each paragraph too: for text that was wrapped before. */
  justifyLastLine?: boolean;
  /** Multiple of `size`. Default comes from the primary font's metrics. */
  lineHeight?: number;
}

/** Glyphs that share a font, script and direction, in visual order. */
export interface ShapedRun {
  /** The font all glyphs come from. */
  readonly font: FontHandle;
  /** UTF-16 range in the line's text. */
  readonly start: number;
  /** First UTF-16 unit after the run. */
  readonly end: number;
  /** ISO 15924 script tag. */
  readonly script: string;
  /** Whether the run reads from right to left. */
  readonly rtl: boolean;
  /** Font units; clusters are UTF-16 offsets in the line's text. */
  readonly glyphs: readonly Glyph[];
}

/** A line of text turned into glyphs. */
export interface ShapedLine {
  /** The logical text of the line. Lines that were wrapped have no spaces at their end. */
  readonly text: string;
  /** Runs from left to right. */
  readonly runs: readonly ShapedRun[];
  /** Width in points. */
  readonly width: number;
  /** Code points no available font covers. */
  readonly missing: readonly number[];
}

/** A line and its place in a box. */
export interface PlacedLine extends ShapedLine {
  /** Whether the paragraph of this line runs from right to left. */
  readonly rtl: boolean;
  /** Left edge inside the box, in points. */
  readonly x: number;
  /** Baseline relative to the first line; negative is further down. */
  readonly y: number;
}

/** Text broken into lines; draw it with {@link JuktoDocument.drawLayout}. */
export interface LayoutResult {
  /** From top to bottom. */
  readonly lines: readonly PlacedLine[];
  /** `maxWidth`, or the widest line without it. */
  readonly width: number;
  /** From the top of the first line to the bottom of the last. */
  readonly height: number;
  /** From the first baseline up to the top, in points. */
  readonly ascent: number;
  /** From the last baseline down to the bottom, in points; negative. */
  readonly descent: number;
  /** Distance between baselines in points. */
  readonly lineHeight: number;
  /** Code points no available font covers. They show as empty boxes. */
  readonly missing: readonly number[];
}

/** Size of a single line of text. */
export interface TextMetrics {
  /** Width in points. */
  readonly width: number;
  /** Above the baseline, in points. */
  readonly ascent: number;
  /** Negative: below the baseline. */
  readonly descent: number;
  /** Distance between baselines in points. */
  readonly lineHeight: number;
}
