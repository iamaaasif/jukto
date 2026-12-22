import type { Jukto } from '@jukto/core';
import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import { PNG } from 'pngjs';
import { type CorpusCase, PAGE } from './corpus.ts';
import { optionsOf } from './draw.ts';
import { fontPath } from './fonts.ts';

/**
 * The case as Skia draws it: Chrome's text engine, which shapes and places
 * glyphs without any of Jukto's code. Only the line breaks come from Jukto.
 */
export function skiaImage(jukto: Jukto, c: CorpusCase, dpi: number): PNG {
  const scale = dpi / 72;
  const canvas = createCanvas(Math.ceil(PAGE.width * scale), Math.ceil(PAGE.height * scale));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = 'black';
  ctx.scale(scale, scale);
  const families = c.font.map((name) => {
    const family = `Jukto ${name}`;
    if (!GlobalFonts.has(family)) GlobalFonts.registerFromPath(fontPath(name), family);
    return `"${family}"`;
  });
  ctx.font = `${c.size}px ${families.join(', ')}`;
  ctx.lang = c.language;
  ctx.direction = c.script === 'Arab' || c.script === 'Hebr' ? 'rtl' : 'ltr';
  ctx.textAlign = 'left';
  if (c.letterSpacing) ctx.letterSpacing = `${c.letterSpacing}px`;
  if (c.features)
    ctx.fontFeatureSettings = Object.entries(c.features)
      .map(([tag, on]) => `"${tag}" ${on ? 1 : 0}`)
      .join(', ');
  const { lines } = jukto.layout(c.text, optionsOf(c));
  for (const line of lines) {
    ctx.wordSpacing = '0px';
    const spaces = line.text.split(' ').length - 1;
    // Justified lines: Jukto widens the spaces.
    if (c.align === 'justify' && spaces) {
      ctx.wordSpacing = `${(line.width - ctx.measureText(line.text).width) / spaces}px`;
    }
    ctx.fillText(line.text, PAGE.x + line.x, PAGE.height - PAGE.y - line.y);
  }
  return PNG.sync.read(canvas.toBuffer('image/png'));
}
