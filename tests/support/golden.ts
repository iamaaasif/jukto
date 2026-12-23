import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { goldenPath } from './corpus.ts';
import { difference } from './render.ts';

export const GOLDEN_DPI = 96;

/** Who looked at a golden image. It counts only while the image stays the same. */
export interface Review {
  sha256: string;
  reviewer: string;
  date: string;
}

const REVIEWS = new URL('../../corpus/reviews.json', import.meta.url);

export const hashOf = (id: string): string =>
  createHash('sha256')
    .update(readFileSync(goldenPath(id)))
    .digest('hex');
export const readReviews = (): Record<string, Review> => JSON.parse(readFileSync(REVIEWS, 'utf8'));
export const writeReviews = (reviews: Record<string, Review>): void => {
  const sorted = Object.fromEntries(Object.entries(reviews).sort(([a], [b]) => (a < b ? -1 : 1)));
  writeFileSync(REVIEWS, `${JSON.stringify(sorted, null, 2)}\n`);
};

export const readGolden = (id: string): PNG | undefined =>
  existsSync(goldenPath(id)) ? PNG.sync.read(readFileSync(goldenPath(id))) : undefined;

/** Stores a page in grey: the corpus is black on white. */
export const writeGolden = (id: string, image: PNG): void => {
  writeFileSync(goldenPath(id), PNG.sync.write(image, { colorType: 0, inputHasAlpha: true, deflateLevel: 9 }));
};

/** Where failed tests leave pictures. CI offers this folder as a download. */
const DIFFERENCES = fileURLToPath(new URL('../../.golden-diff', import.meta.url));

/**
 * Keeps pictures of pages that do not look like their golden image: the page
 * now, the golden image, and where they differ in red. Those of an earlier run
 * with the same name are deleted.
 */
export function differencesOf(name: string, root = DIFFERENCES): { keep(id: string, image: PNG): void } {
  const dir = join(root, name.replace(/\W+/g, '-').replace(/^-|-$/g, ''));
  rmSync(dir, { recursive: true, force: true });
  return {
    keep(id, image) {
      mkdirSync(dir, { recursive: true });
      const save = (kind: string, picture: PNG): void =>
        writeFileSync(join(dir, `${id}.${kind}.png`), PNG.sync.write(picture));
      save('now', image);
      const golden = readGolden(id);
      if (!golden) return;
      save('golden', golden);
      if (golden.width !== image.width || golden.height !== image.height) return;
      const diff = new PNG({ width: image.width, height: image.height });
      difference(image, golden, diff);
      save('diff', diff);
    },
  };
}
