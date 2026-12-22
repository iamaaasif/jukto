import type { Jukto } from '@jukto/core';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { loadCorpus, loadExpected, PAGE } from './support/corpus.ts';
import { corpusJukto, describeCase } from './support/draw.ts';

let jukto: Jukto;
beforeAll(async () => {
  jukto = await corpusJukto();
});
afterAll(() => jukto.dispose());

const cases = loadCorpus();

test('the corpus covers every script of 1.0', () => {
  expect(new Set(cases.map((c) => c.script))).toEqual(
    new Set(['Beng', 'Deva', 'Taml', 'Arab', 'Hebr', 'Thai', 'Latn', 'Hang']),
  );
  expect(cases.length).toBeGreaterThan(30);
});

describe('stored glyph runs and operators', () => {
  for (const c of cases) {
    test(c.id, () => {
      const actual = JSON.parse(JSON.stringify(describeCase(jukto, c, PAGE.x, PAGE.y)));
      const expected = loadExpected(c.id);
      expect(actual.lines).toEqual(expected.lines);
      expect(actual.operators).toBe(expected.operators);
    });
  }
  test('no case draws a missing glyph', () => {
    for (const c of cases) {
      for (const line of loadExpected(c.id).lines) {
        for (const run of line.runs)
          expect(
            run.glyphs.filter((g) => g[0] === 0),
            `${c.id}: ${line.text}`,
          ).toEqual([]);
      }
    }
  });
});
