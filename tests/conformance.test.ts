import { readFileSync } from 'node:fs';
import type { Jukto } from '@jukto/core';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { readTrueType } from '../packages/core/test/sfnt-tools.ts';
import { loadCorpus, loadExpected, objectsUrl, PAGE } from './support/corpus.ts';
import { corpusJukto, describeCase, describeObjects, fontKey, optionsOf } from './support/draw.ts';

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

test('the font objects are the stored ones', async () => {
  const stored = JSON.parse(readFileSync(objectsUrl, 'utf8'));
  expect(Object.keys(stored)).toEqual(cases.map((c) => c.id));
  for (const c of cases) expect(await describeObjects(jukto, c), c.id).toEqual(stored[c.id]);
});

test('the widths in the PDF equal the advances in the embedded fonts', async () => {
  for (const c of cases) {
    const doc = jukto.createDocument();
    doc.drawText(c.text, 0, 0, { ...optionsOf(c), fontKey });
    for (const { objects, font } of await doc.finalize()) {
      if (font.format !== 'truetype') continue;
      const stream = (suffix: string) => objects.find((o) => o.id.endsWith(suffix))!.stream!;
      const file = readTrueType(stream(':file'));
      const gids = stream(':gids');
      const widths = objects.find((o) => o.id.endsWith(':cidfont'))!.dict.W as [number, number[]];
      expect(widths).toHaveLength(2);
      const upem = file.t.head!.getUint16(18);
      widths[1].forEach((width, i) => {
        const cid = widths[0] + i;
        const gid = (gids[cid * 2]! << 8) | gids[cid * 2 + 1]!;
        expect(Math.abs((file.advance(gid) * 1000) / upem - width), `${c.id}, CID ${cid}`).toBeLessThanOrEqual(1);
      });
    }
  }
});
