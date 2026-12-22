import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createCanvas } from '@napi-rs/canvas';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';
import { withFile } from './extract.ts';

/** One page as poppler draws it. */
export const popplerImage = (pdf: Uint8Array, { page = 1, dpi = 96 } = {}): PNG =>
  withFile(pdf, (path) => {
    execFileSync(
      'pdftoppm',
      ['-r', String(dpi), '-f', String(page), '-l', String(page), '-singlefile', '-png', path, path],
      {
        stdio: ['ignore', 'ignore', 'ignore'],
      },
    );
    return PNG.sync.read(readFileSync(`${path}.png`));
  });

/** Every page as poppler draws it. */
export const popplerImages = (pdf: Uint8Array, dpi: number): PNG[] =>
  withFile(pdf, (path) => {
    execFileSync('pdftoppm', ['-r', String(dpi), '-png', path, path], { stdio: ['ignore', 'ignore', 'ignore'] });
    return readdirSync(dirname(path))
      .filter((name) => name.endsWith('.png'))
      .sort()
      .map((name) => PNG.sync.read(readFileSync(join(dirname(path), name))));
  });

/** Every page as pdf.js draws it. */
export async function pdfjsImages(pdf: Uint8Array, dpi: number): Promise<PNG[]> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = pdfjs.getDocument({ data: pdf.slice(), verbosity: 0, disableFontFace: true });
  const doc = await task.promise;
  const images: PNG[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const viewport = page.getViewport({ scale: dpi / 72 });
    const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
    await page.render({ canvas: canvas as never, canvasContext: canvas.getContext('2d') as never, viewport }).promise;
    images.push(PNG.sync.read(await canvas.encode('png')));
  }
  await task.destroy();
  return images;
}

/** How much ink an image has, in pixels that are not white. */
export function inkOf({ data }: PNG): number {
  let ink = 0;
  for (let i = 0; i < data.length; i += 4)
    if ((data[i] as number) + (data[i + 1] as number) + (data[i + 2] as number) < 700) ink++;
  return ink;
}

/** Share of the ink that differs between two pages, ignoring anti-aliasing. */
export function difference(a: PNG, b: PNG, diff?: PNG): number {
  if (a.width !== b.width || a.height !== b.height) return 1;
  const wrong = pixelmatch(a.data, b.data, diff?.data, a.width, a.height, { threshold: 0.3 });
  return wrong / Math.max(1, inkOf(a), inkOf(b));
}

const isInk = (image: PNG, x: number, y: number): boolean => {
  if (x < 0 || y < 0 || x >= image.width || y >= image.height) return false;
  const at = (y * image.width + x) * 4;
  return (image.data[at] as number) + (image.data[at + 1] as number) + (image.data[at + 2] as number) < 700;
};

/**
 * Share of clearly drawn pixels with no ink near them in the other image, in
 * either direction. Renderers differ in line weight and rounding, which this
 * ignores; a missing, extra or moved glyph shows.
 */
export function stray(a: PNG, b: PNG, radius = 1): number {
  const missing = (from: PNG, to: PNG): number => {
    let dark = 0;
    let alone = 0;
    for (let y = 0; y < from.height; y++) {
      for (let x = 0; x < from.width; x++) {
        if ((from.data[(y * from.width + x) * 4] as number) > 100) continue;
        dark++;
        let near = false;
        for (let dy = -radius; dy <= radius && !near; dy++)
          for (let dx = -radius; dx <= radius && !near; dx++) near = isInk(to, x + dx, y + dy);
        if (!near) alone++;
      }
    }
    return alone / Math.max(1, dark);
  };
  return Math.max(missing(a, b), missing(b, a));
}
