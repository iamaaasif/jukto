import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { goldenPath } from './corpus.ts';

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
