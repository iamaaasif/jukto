// Regenerates corpus/expected. Run it on purpose, read the diff, and say in the
// commit why the expected output changed.
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { expectedUrl, loadCorpus, objectsUrl, PAGE } from '../tests/support/corpus.ts';
import { corpusJukto, describeCase, describeObjects } from '../tests/support/draw.ts';

const dir = new URL('../corpus/expected/', import.meta.url);
mkdirSync(dir, { recursive: true });
const jukto = await corpusJukto();
const cases = loadCorpus();
const keep = new Set(cases.map((c) => `${c.id}.json`));
for (const name of readdirSync(dir)) if (!keep.has(name)) rmSync(new URL(name, dir));
for (const c of cases) {
  // One glyph per line keeps diffs readable.
  const json = JSON.stringify(describeCase(jukto, c, PAGE.x, PAGE.y), null, 1).replace(
    /\[\s+(-?[\d.e-]+),\s+(-?[\d.e-]+),\s+(-?[\d.e-]+),\s+(-?[\d.e-]+),\s+(-?[\d.e-]+)\s+\]/g,
    '[$1,$2,$3,$4,$5]',
  );
  writeFileSync(expectedUrl(c.id), `${json}\n`);
}
const objects = Object.fromEntries(
  await Promise.all(cases.map(async (c) => [c.id, await describeObjects(jukto, c)] as const)),
);
writeFileSync(objectsUrl, `${JSON.stringify(objects, null, 1)}\n`);
console.log(`${cases.length} cases written`);
