import type { CidEntry, FontUsage } from './cids.ts';
import { formatNumber } from './number.ts';
import { drawablePieces, type Piece, type PieceRun } from './pieces.ts';
import { cidHex, utf16Hex } from './tounicode.ts';

/** What the writer needs to know about a font. */
export interface WriterFont {
  readonly unitsPerEm: number;
  readonly format: 'truetype' | 'cff';
  /** Unshaped advance in font units. */
  advance(gid: number): number;
}

export interface WriterRun<F extends WriterFont> extends PieceRun {
  readonly font: F;
}

export interface WriterLine<F extends WriterFont> {
  readonly text: string;
  readonly runs: readonly WriterRun<F>[];
}

const SPACES = /^\s+$/u;
/** Moves this small (1/1000 em) are rounding noise, not kerning. */
const NOISE = 1;
/** A CFF width may differ this much from the shaped one before it costs a new resource. */
const CFF_TOLERANCE = 100;

const round = (n: number): number => Math.floor(n + 0.5);

/**
 * Writes one line at a baseline position: a marked-content span with the
 * logical text, and `TJ` operators with every glyph where HarfBuzz put it.
 * See ISO 32000-1, 9.4 (text operators) and 14.9.4 (ActualText).
 *
 * Readers guess spaces from gaps and backward steps between glyphs. So each
 * piece is as wide as the distance to the next one, and only spaces leave a gap.
 *
 * `php/dompdf/src/Pdf/LineWriter.php` is a port of this function. Both must
 * produce the same bytes; the corpus checks that.
 */
export function writeLine<F extends WriterFont>(
  line: WriterLine<F>,
  x: number,
  y: number,
  size: number,
  usageOf: (font: F) => FontUsage,
  keyOf: (font: F, resource: number) => string,
): string {
  let body = '';
  let array = '';
  let hex = '';
  let resourceKey = '';
  let rise = '0';
  // Positions along the line in 1/1000 em: where the next run starts by
  // HarfBuzz's count, and where the PDF text position is.
  let pen = 0;
  let current = 0;

  const closeString = (): void => {
    if (hex) array += `${array ? ' ' : ''}<${hex}>`;
    hex = '';
  };
  const closeArray = (): void => {
    closeString();
    if (array) body += `[${array}] TJ\n`;
    array = '';
  };

  for (const run of line.runs) {
    const { font } = run;
    const milli = 1000 / font.unitsPerEm;
    const usage = usageOf(font);
    const pieces = drawablePieces(run, line.text, () => usage.canCompose());
    const targets = pieces.map((piece) => pen + piece.x * milli);
    let advance = 0;
    for (const glyph of run.glyphs) advance += glyph.xAdvance;
    pen += advance * milli;

    pieces.forEach((piece, i) => {
      const target = targets[i] as number;
      const own = round((font.advance((piece.parts[0] as { gid: number }).gid) * 1000) / font.unitsPerEm);
      // Never 0: pdf.js does not see such a glyph and adds a space after it.
      const reach = Math.max(1, round((targets[i + 1] ?? pen) - target));
      const { resource, cid } = usage.code(piece.parts, piece.text, widthOf(font, piece, own, reach), own);
      const { width } = (usage.resources[resource] as ReadonlyMap<number, CidEntry>).get(cid) as CidEntry;
      const key = keyOf(font, resource);
      if (key !== resourceKey) {
        closeArray();
        body += resourceKey
          ? `/${key} ${formatNumber(size)} Tf\n`
          : `/${key} ${formatNumber(size)} Tf 0 Tc 0 Tw 100 Tz 0 Ts\n1 0 0 1 ${formatNumber(x)} ${formatNumber(y)} Tm\n`;
        resourceKey = key;
      }
      const pieceRise = formatNumber((piece.y * size) / font.unitsPerEm);
      if (pieceRise !== rise) {
        closeArray();
        body += `${pieceRise} Ts\n`;
        rise = pieceRise;
      }
      const move = round(current - target);
      if (Math.abs(move) > NOISE) {
        closeString();
        array += `${array ? ' ' : ''}${move}`;
        current -= move;
      }
      hex += cidHex(cid);
      current += width;
    });
  }
  if (!resourceKey) return '';
  closeArray();
  if (rise !== '0') body += '0 Ts\n';
  const block = `BT\n${body}ET\n`;
  // Readers put right-to-left text in order themselves, going by position.
  // poppler and PDFium do that to ActualText too and end up reversing it.
  if (line.runs.some((run) => run.rtl)) return block;
  return `/Span <</ActualText <FEFF${utf16Hex(line.text)}>>> BDC\n${block}EMC\n`;
}

/** The width a piece gets in `W`, in 1/1000 em, given its own one. */
function widthOf(font: WriterFont, piece: Piece, own: number, reach: number): number {
  if (piece.parts.length > 1) return reach;
  if (SPACES.test(piece.text)) return own;
  // CFF fonts need a resource per width, so small differences become moves.
  return font.format === 'cff' && Math.abs(reach - own) <= CFF_TOLERANCE ? own : reach;
}
