// Reference images of the corpus.
//
//   pnpm golden:review                        writes a page that shows every image
//   pnpm golden:update [case...]              stores the current rendering, unreviewed
//   pnpm golden:approve --by "Name" <case...> stores it and records who approved it
//
// Only approve cases in a script that you read. See corpus/REVIEWERS.md.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { PNG } from 'pngjs';
import { ADAPTERS } from '../tests/support/adapters.ts';
import { loadCorpus } from '../tests/support/corpus.ts';
import { corpusJukto } from '../tests/support/draw.ts';
import {
  GOLDEN_DPI,
  hashOf,
  type Review,
  readGolden,
  readReviews,
  writeGolden,
  writeReviews,
} from '../tests/support/golden.ts';
import { skiaImage } from '../tests/support/reference.ts';
import { difference, popplerImages, stray } from '../tests/support/render.ts';

const { values, positionals } = parseArgs({ allowPositionals: true, options: { by: { type: 'string' } } });
const [command, ...ids] = positionals;
const all = loadCorpus();
const unknown = ids.filter((id) => !all.some((c) => c.id === id));
if (unknown.length > 0) throw new Error(`no such case: ${unknown.join(', ')}`);
const cases = ids.length > 0 ? all.filter((c) => ids.includes(c.id)) : all;
const jukto = await corpusJukto();
const render = async (adapter: string) =>
  popplerImages(await (ADAPTERS[adapter] as (typeof ADAPTERS)[string])(jukto, cases), GOLDEN_DPI);
const reviews = readReviews();
const isReviewed = (id: string): Review | undefined =>
  readGolden(id) && reviews[id]?.sha256 === hashOf(id) ? reviews[id] : undefined;

if (command === 'update' || command === 'approve') {
  if (command === 'approve' && (!values.by || ids.length === 0)) {
    throw new Error('say who approves and what: pnpm golden:approve --by "Name" <case...>');
  }
  const images = await render('pdf-lib');
  let changed = 0;
  cases.forEach((c, i) => {
    const image = images[i] as PNG;
    const old = readGolden(c.id);
    if (!old || difference(image, old) > 0) {
      writeGolden(c.id, image);
      delete reviews[c.id];
      changed++;
    }
    if (command === 'approve') {
      reviews[c.id] = {
        sha256: hashOf(c.id),
        reviewer: values.by as string,
        date: new Date().toISOString().slice(0, 10),
      };
    }
  });
  writeReviews(reviews);
  console.log(
    `${changed} of ${cases.length} images changed${command === 'approve' ? `, approved by ${values.by}` : ''}`,
  );
} else if (command === 'review') {
  const dir = new URL('../.golden-review/', import.meta.url);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const save = (name: string, image: PNG): string => {
    writeFileSync(new URL(name, dir), PNG.sync.write(image));
    return name;
  };
  const names = Object.keys(ADAPTERS);
  const drawn: PNG[][] = [];
  for (const name of names) drawn.push(await render(name));
  const escapeHtml = (text: string): string => text.replace(/[&<]/g, (c) => (c === '&' ? '&amp;' : '&lt;'));
  const figure = (title: string, file: string): string =>
    `<figure><img src="${file}" loading="lazy" alt=""><figcaption>${title}</figcaption></figure>`;
  const sections = cases.map((c, i) => {
    const golden = readGolden(c.id);
    const skia = skiaImage(jukto, c, GOLDEN_DPI);
    const figures = [figure('Reference: Skia, the text engine of Chrome', save(`${c.id}.skia.png`, skia))];
    figures.push(
      golden ? figure('Stored golden image', save(`${c.id}.golden.png`, golden)) : '<p>No golden image yet.</p>',
    );
    names.forEach((name, k) => {
      const image = drawn[k]?.[i] as PNG;
      const file = `${c.id}.${name.replace(/\W+/g, '-')}`;
      const title = `${name}: ${(stray(image, skia, 2) * 100).toFixed(1)}% of the ink is off the reference`;
      figures.push(figure(title, save(`${file}.png`, image)));
      if (!golden) return;
      const diff = new PNG({ width: image.width, height: image.height });
      const share = difference(image, golden, diff);
      if (share > 0)
        figures.push(figure(`${name}, difference: ${(share * 100).toFixed(2)}%`, save(`${file}.diff.png`, diff)));
    });
    const review = isReviewed(c.id);
    const status = review
      ? `approved by ${escapeHtml(review.reviewer)}, ${review.date}`
      : '<strong>not reviewed</strong>';
    return `<section id="${c.id}"><h2>${c.id} <small>${status}</small></h2>
<p>${escapeHtml(c.font.join(', '))}</p><pre lang="${c.language}" dir="auto">${escapeHtml(c.text)}</pre>
<div>${figures.join('\n')}</div></section>`;
  });
  const html = `<!doctype html><html lang="en"><meta charset="utf-8"><title>Jukto golden images</title>
<style>body{font:16px/1.5 system-ui;margin:2rem;max-width:80rem}div{display:flex;flex-wrap:wrap;gap:1rem}
figure{margin:0}img{border:1px solid #999;max-width:100%}small{font-weight:normal}pre{white-space:pre-wrap}</style>
<h1>Golden images</h1><p>Compare each text with the images. If it reads right, run
<code>pnpm golden:approve --by "Your Name" ${escapeHtml('<case...>')}</code>.</p>
${sections.join('\n')}</html>`;
  writeFileSync(new URL('index.html', dir), html);
  console.log(`open ${fileURLToPath(new URL('index.html', dir))}`);
} else throw new Error('use golden:review, golden:update or golden:approve');
jukto.dispose();
