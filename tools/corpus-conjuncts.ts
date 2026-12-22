// Writes corpus/cases/bengali-conjuncts.json: every conjunct the Bangla test
// fonts draw as one glyph, plus reph, ra-phala and ya-phala on every consonant.
import { writeFileSync } from 'node:fs';
import { createJukto } from '../packages/core/src/index.ts';
import { type FontName, fontBytes } from '../tests/support/fonts.ts';

const FONTS: FontName[] = ['Noto Sans Bengali', 'Noto Serif Bengali', 'Hind Siliguri', 'Tiro Bangla', 'Baloo Da 2'];
const CONSONANTS = [...'কখগঘঙচছজঝঞটঠডঢণতথদধনপফবভমযরলশষসহ'];
const PER_LINE = 14;
const LINES = 9;

const jukto = await createJukto({ cacheSize: 0 });
const cases = [];
for (const font of FONTS) {
  jukto.registerFont(font, fontBytes(font));
  const glyphs = (text: string) =>
    jukto.shape(text, { font, size: 10 }).runs.flatMap((r) => r.glyphs.map((g) => g.gid));
  const alone = new Set(CONSONANTS.map((c) => glyphs(c)[0]));
  const isLigature = (text: string) => {
    const g = glyphs(text);
    return g.length === 1 && g[0] !== 0 && !alone.has(g[0]);
  };
  const found = new Set<string>();
  for (const a of CONSONANTS) {
    for (const b of CONSONANTS) {
      if (isLigature(`${a}্${b}`)) found.add(`${a}্${b}`);
      for (const c of CONSONANTS) if (isLigature(`${a}্${b}্${c}`)) found.add(`${a}্${b}্${c}`);
    }
    found.add(`র্${a}`).add(`${a}্র`).add(`${a}্য`);
  }
  const all = [...found];
  const slug = font.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  for (let page = 0; page * PER_LINE * LINES < all.length; page++) {
    const lines = [];
    for (let l = 0; l < LINES; l++) {
      const line = all.slice((page * LINES + l) * PER_LINE, (page * LINES + l + 1) * PER_LINE);
      if (line.length > 0) lines.push(line.join(' '));
    }
    cases.push({ id: `bn-conjuncts-${slug}-${page + 1}`, font, size: 16, text: lines.join('\n') });
  }
  console.log(`${font}: ${all.length} conjuncts`);
}
writeFileSync(
  new URL('../corpus/cases/bengali-conjuncts.json', import.meta.url),
  `${JSON.stringify({ script: 'Beng', language: 'bn', cases }, null, 2)}\n`,
);
