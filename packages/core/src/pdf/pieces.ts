import type { Glyph } from '../wasm/harfbuzz.ts';
import type { GlyphPart } from './cids.ts';
import { clustersOf, glyphTexts } from './text-map.ts';

/** Something drawn with a single character ID. Positions are font units from the run's start. */
export interface Piece {
  readonly text: string;
  readonly x: number;
  readonly y: number;
  /** One glyph, or several to be joined into a composite glyph. */
  readonly parts: readonly GlyphPart[];
}

export interface PieceRun {
  readonly start: number;
  readonly end: number;
  readonly rtl: boolean;
  readonly glyphs: readonly Glyph[];
}

const MARK_FIRST = /^\p{Cf}*\p{M}/u;
const NONSPACING = /^\p{Mn}+$/u;
const NOT_A_LETTER = /^\p{Mn}*$/u;
/** What surplus glyphs copy as when they cannot be joined to a neighbour. */
const NOTHING = '\u200b';

const round = (n: number): number => Math.floor(n + 0.5);

/**
 * Cuts a run into the pieces that get a character ID each.
 *
 * Left to right, a piece is a syllable: every reader then sees one glyph with
 * the right text and width, whatever HarfBuzz used to build it. Right to left,
 * a piece is a letter with its marks. Readers reverse such lines character by
 * character, so its characters are listed in visual order.
 */
export function drawablePieces(run: PieceRun, text: string, canCompose: () => boolean): Piece[] {
  const { glyphs, rtl, start, end } = run;
  const pens: number[] = [];
  let pen = 0;
  for (const glyph of glyphs) {
    pens.push(pen);
    pen += glyph.xAdvance;
  }
  const single = (i: number, copied: string): Piece => {
    const g = glyphs[i] as Glyph;
    return { text: copied, x: (pens[i] as number) + g.xOffset, y: g.yOffset, parts: [{ gid: g.gid, x: 0, y: 0 }] };
  };
  const joined = (first: number, last: number, copied: string): Piece | undefined => {
    if (first === last) return single(first, copied);
    const origin = pens[first] as number;
    const parts = glyphs.slice(first, last + 1).map((g, k) => ({
      gid: g.gid,
      x: round((pens[first + k] as number) - origin + g.xOffset),
      y: g.yOffset,
    }));
    return canCompose() ? { text: copied, x: origin, y: 0, parts } : undefined;
  };

  const out: Piece[] = [];
  if (!rtl) {
    const groups: { first: number; last: number; from: number; to: number }[] = [];
    for (const cluster of clustersOf(glyphs, start, end, false)) {
      const previous = groups[groups.length - 1];
      if (previous && MARK_FIRST.test(text.slice(cluster.from, cluster.to))) {
        previous.last = cluster.last;
        previous.to = cluster.to;
      } else groups.push({ ...cluster });
    }
    for (const { first, last, from, to } of groups) {
      const piece = joined(first, last, text.slice(from, to));
      if (piece) out.push(piece);
      else {
        const texts = glyphTexts(glyphs.slice(first, last + 1), text, from, to, false);
        texts.forEach((copied, k) => {
          out.push(single(first + k, copied || NOTHING));
        });
      }
    }
    return out;
  }

  // Readers reverse the characters of a ligature along with everything else.
  const texts = glyphTexts(glyphs, text, start, end, true).map((copied) => [...copied].reverse().join(''));
  for (let i = 0; i < glyphs.length; i++) {
    // Marks and surplus glyphs sit to the left of their letter.
    let last = i;
    while (last < glyphs.length - 1 && NOT_A_LETTER.test(texts[last] as string)) last++;
    const piece = joined(i, last, texts.slice(i, last + 1).join(''));
    if (piece) {
      out.push(piece);
      i = last;
    } else out.push(single(i, texts[i] || NOTHING));
  }
  return basesFirst(out);
}

/**
 * Draws right-to-left letters that could not be joined before their marks.
 * HarfBuzz puts marks first, which makes the position step back, and readers
 * that go by position would see two words there. The characters stay in place.
 */
function basesFirst(pieces: readonly Piece[]): Piece[] {
  const order: Piece[] = [];
  let marks: Piece[] = [];
  for (const piece of pieces) {
    if (NONSPACING.test(piece.text)) marks.push(piece);
    else {
      order.push(piece, ...marks);
      marks = [];
    }
  }
  order.push(...marks);
  return order.map((piece, i) => ({ ...piece, text: (pieces[i] as Piece).text }));
}
