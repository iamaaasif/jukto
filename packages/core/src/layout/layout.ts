import type { Font } from '../fonts/font.ts';
import type { Shaper } from '../shape/shaper.ts';
import type { LayoutResult, PlacedLine, ShapedLine, TextMetrics } from '../types.ts';
import type { ResolvedOptions } from './options.ts';
import { justify, Paragraph } from './paragraph.ts';

export function lineMetrics(font: Font, size: number, lineHeight?: number): Omit<TextMetrics, 'width'> {
  const scale = size / font.unitsPerEm;
  return {
    ascent: font.ascent * scale,
    descent: font.descent * scale,
    lineHeight: lineHeight === undefined ? (font.ascent - font.descent + font.lineGap) * scale : lineHeight * size,
  };
}

/** Wraps and aligns text; positions are relative to the first baseline. */
export function layoutText(
  text: string,
  fonts: readonly Font[],
  options: ResolvedOptions,
  shaper: Shaper,
): LayoutResult {
  const { maxWidth, size } = options;
  const rows: { line: ShapedLine; last: boolean; rtl: boolean }[] = [];
  const missing = new Set<number>();
  for (const part of text.split('\n')) {
    const paragraph = new Paragraph(part, fonts, options, shaper);
    for (const cp of paragraph.missing) missing.add(cp);
    const lines = maxWidth === undefined ? [paragraph.single()] : paragraph.wrap(maxWidth);
    const rtl = (paragraph.baseLevel & 1) === 1;
    rows.push(...lines.map((line, i) => ({ line, last: i === lines.length - 1, rtl })));
  }
  const width = maxWidth ?? rows.reduce((w, r) => Math.max(w, r.line.width), 0);
  const metrics = lineMetrics(fonts[0] as Font, size, options.lineHeight);

  const lines = rows.map(({ line, last, rtl }, i): PlacedLine => {
    let align = options.align;
    if (align === 'justify') {
      if (maxWidth !== undefined && (!last || options.justifyLastLine)) line = justify(line, maxWidth, size);
      align = 'start';
    }
    if (align === 'start') align = rtl ? 'right' : 'left';
    else if (align === 'end') align = rtl ? 'left' : 'right';
    const free = width - line.width;
    const x = align === 'left' ? 0 : align === 'right' ? free : free / 2;
    return { ...line, rtl, x, y: i === 0 ? 0 : -i * metrics.lineHeight };
  });
  return {
    lines,
    width,
    height: (lines.length - 1) * metrics.lineHeight + metrics.ascent - metrics.descent,
    ...metrics,
    missing: [...missing],
  };
}
