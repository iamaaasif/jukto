import { JuktoError } from '../errors.ts';
import type { Direction } from '../itemize/itemize.ts';
import type { Align, LayoutOptions } from '../types.ts';
import type { Feature } from '../wasm/harfbuzz.ts';

export interface ResolvedOptions {
  size: number;
  features: readonly Feature[];
  language: string;
  direction: Direction;
  letterSpacing: number;
  wordSpacing: number;
  maxWidth: number | undefined;
  align: Align;
  justifyLastLine: boolean;
  lineHeight: number | undefined;
}

const bad = (message: string): JuktoError => new JuktoError('BAD_OPTION', message);
const ALIGNMENTS: ReadonlySet<string> = new Set(['left', 'center', 'right', 'justify', 'start', 'end']);
const DIRECTIONS: ReadonlySet<string> = new Set(['auto', 'ltr', 'rtl']);

export function resolveOptions(options: LayoutOptions): ResolvedOptions {
  const {
    size,
    language = 'und',
    direction = 'auto',
    letterSpacing = 0,
    wordSpacing = 0,
    maxWidth,
    align = 'start',
    justifyLastLine = false,
    lineHeight,
  } = options;
  if (!(size > 0 && Number.isFinite(size))) throw bad(`size must be a positive number, got ${size}`);
  if (!Number.isFinite(letterSpacing)) throw bad(`letterSpacing must be a number, got ${letterSpacing}`);
  if (!Number.isFinite(wordSpacing)) throw bad(`wordSpacing must be a number, got ${wordSpacing}`);
  if (maxWidth !== undefined && !(maxWidth >= 0)) throw bad(`maxWidth must not be negative, got ${maxWidth}`);
  if (lineHeight !== undefined && !(lineHeight > 0 && Number.isFinite(lineHeight))) {
    throw bad(`lineHeight must be a positive number, got ${lineHeight}`);
  }
  if (!ALIGNMENTS.has(align)) throw bad(`unknown align "${align}"`);
  if (!DIRECTIONS.has(direction)) throw bad(`unknown direction "${direction}"`);
  if (!/^[A-Za-z0-9-]{1,64}$/.test(language)) throw bad(`language must be a BCP 47 tag, got "${language}"`);

  const settings = new Map<string, number>();
  // Spaced-out letters must not stay joined in a ligature.
  if (letterSpacing !== 0) settings.set('liga', 0).set('clig', 0);
  for (const [tag, value] of Object.entries(options.features ?? {})) {
    if (!/^[\x20-\x7e]{4}$/.test(tag)) throw bad(`OpenType feature tags have four characters, got "${tag}"`);
    const number = Number(value);
    if (!Number.isInteger(number) || number < 0) throw bad(`feature "${tag}" needs true, false or a whole number`);
    settings.set(tag, number);
  }
  const features = [...settings].map(([tag, value]) => ({ tag, value })).sort((a, b) => (a.tag < b.tag ? -1 : 1));
  return {
    size,
    features,
    language,
    direction,
    letterSpacing,
    wordSpacing,
    maxWidth,
    align,
    justifyLastLine,
    lineHeight,
  };
}
