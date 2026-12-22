import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { FontName } from './fonts.ts';

const DIR = new URL('../../corpus/', import.meta.url);

export interface CorpusCase {
  id: string;
  text: string;
  font: FontName[];
  size: number;
  script: string;
  language: string;
  maxWidth?: number;
  align?: 'left' | 'center' | 'right' | 'justify' | 'start' | 'end';
  letterSpacing?: number;
  features?: Record<string, boolean>;
  /**
   * Set when a line mixes directions: readers then order the words by rules of
   * their own, so only the characters can be compared. See
   * docs/decisions/0004-right-to-left-text.md.
   */
  extraction?: 'characters';
}

/** [gid, cluster, xAdvance, xOffset, yOffset] */
export type StoredGlyph = [number, number, number, number, number];
export interface ExpectedCase {
  id: string;
  lines: {
    text: string;
    x: number;
    y: number;
    runs: { font: FontName; start: number; end: number; script: string; rtl: boolean; glyphs: StoredGlyph[] }[];
  }[];
  operators: string;
}

type RawCase = Omit<CorpusCase, 'font' | 'size' | 'script' | 'language'> & {
  font?: FontName | FontName[];
  size?: number;
};
interface RawFile {
  script: string;
  language: string;
  font?: FontName | FontName[];
  cases: RawCase[];
}

/** Reads and checks every case file. */
export function loadCorpus(): CorpusCase[] {
  const cases: CorpusCase[] = [];
  const seen = new Set<string>();
  for (const name of readdirSync(new URL('cases/', DIR)).sort()) {
    const file = JSON.parse(readFileSync(new URL(`cases/${name}`, DIR), 'utf8')) as RawFile;
    for (const raw of file.cases) {
      if (seen.has(raw.id)) throw new Error(`corpus case "${raw.id}" exists twice`);
      if (!raw.text) throw new Error(`corpus case "${raw.id}" has no text`);
      seen.add(raw.id);
      const font = raw.font ?? file.font ?? 'Noto Sans Bengali';
      cases.push({
        ...raw,
        script: file.script,
        language: file.language,
        size: raw.size ?? 18,
        font: Array.isArray(font) ? font : [font],
      });
    }
  }
  return cases;
}

export const expectedUrl = (id: string): URL => new URL(`expected/${id}.json`, DIR);
/** Fingerprints of the font objects of every case, by case and object. */
export const objectsUrl = new URL('objects.json', DIR);
export const goldenPath = (id: string): string => fileURLToPath(new URL(`goldens/${id}.png`, DIR));

export function loadExpected(id: string): ExpectedCase {
  const url = expectedUrl(id);
  if (!existsSync(url))
    throw new Error(`no expected output for "${id}"; run \`pnpm corpus:update\` and review the diff`);
  return JSON.parse(readFileSync(url, 'utf8')) as ExpectedCase;
}

/** Page every case is drawn on: a 40-point margin around a 420-point column. */
export const PAGE = { width: 500, height: 320, x: 40, y: 270 } as const;
