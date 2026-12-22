import { execFileSync } from 'node:child_process';
import { describe, expect, test } from 'vitest';
import { loadCorpus, loadExpected } from './support/corpus.ts';
import { hasTool } from './support/extract.ts';
import { fontPath } from './support/fonts.ts';

interface HbGlyph {
  g: number;
  cl: number;
  dx?: number;
  dy?: number;
  ax: number;
}

const codes = (text: string): string => [...text].map((c) => (c.codePointAt(0) as number).toString(16)).join(',');

/**
 * The stored glyph runs come from Jukto itself, so this checks them against the
 * command-line tool of the system's HarfBuzz.
 */
describe.skipIf(!hasTool('hb-shape'))('stored glyph runs equal hb-shape', () => {
  test.each(loadCorpus().map((c) => [c.id, c] as const))('%s', (id, c) => {
    // Spacing options change advances after shaping.
    const spaced = c.letterSpacing !== undefined;
    for (const line of loadExpected(id).lines) {
      for (const run of line.runs) {
        const text = line.text.slice(run.start, run.end);
        const features = Object.entries(c.features ?? {}).map(([tag, on]) => `${on ? '+' : '-'}${tag}`);
        const json = execFileSync(
          'hb-shape',
          [
            '--output-format=json',
            '--no-glyph-names',
            '--cluster-level=1',
            '--remove-default-ignorables',
            `--direction=${run.rtl ? 'rtl' : 'ltr'}`,
            `--script=${run.script}`,
            `--language=${c.language}`,
            ...(features.length ? [`--features=${features.join(',')}`] : []),
            ...(run.start > 0 ? [`--unicodes-before=${codes(line.text.slice(0, run.start))}`] : []),
            ...(run.end < line.text.length ? [`--unicodes-after=${codes(line.text.slice(run.end))}`] : []),
            `--unicodes=${codes(text)}`,
            fontPath(run.font),
          ],
          { encoding: 'utf8' },
        );
        // hb-shape counts characters, Jukto UTF-16 units.
        const offsets: number[] = [];
        let at = run.start;
        for (const char of text) {
          offsets.push(at);
          at += char.length;
        }
        const theirs = (JSON.parse(json) as HbGlyph[]).map(({ g, cl, ax, dx = 0, dy = 0 }) => {
          const cluster = offsets[cl] as number;
          const free = spaced || (c.align === 'justify' && line.text[cluster] === ' ');
          return [g, cluster, free ? 'any' : ax, dx, dy];
        });
        const ours = run.glyphs.map(([gid, cluster, advance, dx, dy]) => {
          const free = spaced || (c.align === 'justify' && line.text[cluster] === ' ');
          return [gid, cluster, free ? 'any' : advance, dx, dy];
        });
        expect(ours, `${line.text} [${run.start}, ${run.end})`).toEqual(theirs);
      }
    }
  });
});
