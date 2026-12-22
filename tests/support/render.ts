import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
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
