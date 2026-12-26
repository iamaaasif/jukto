// Draws the pictures in the README and on the start page of the docs: the same
// jsPDF code without and with Jukto. Run it in the test container, whose
// poppler version is fixed:
//   bash tools/ci-image/run.sh node --import ./tools/alias.mjs tools/make-images.ts
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createJukto } from '@jukto/core';
import { applyJukto } from '@jukto/jspdf';
import { createCanvas, GlobalFonts, loadImage } from '@napi-rs/canvas';
import { jsPDF } from 'jspdf';

const FONT = 'fonts/NotoSansBengali-Regular.ttf';
const work = mkdtempSync(join(tmpdir(), 'jukto-images-'));

const jukto = await createJukto();
jukto.registerFont('Bangla', readFileSync(FONT));
await applyJukto(jsPDF, jukto);

function create(joined: boolean, format: [number, number]): jsPDF {
  const doc = new jsPDF({ unit: 'pt', format, orientation: format[0] > format[1] ? 'landscape' : 'portrait' });
  if (joined) doc.addJuktoFont('Bangla');
  else {
    doc.addFileToVFS('Bangla.ttf', readFileSync(FONT).toString('base64'));
    doc.addFont('Bangla.ttf', 'Bangla', 'normal');
  }
  return doc.setFont('Bangla');
}

function save(doc: jsPDF, name: string): string {
  const path = join(work, name);
  writeFileSync(path, new Uint8Array(doc.output('arraybuffer')));
  return path;
}

// The word of the start page. Its page is cut to the word, with the baseline
// 0.35 em above the bottom; style.css lines the headline up with 0.62 em.
const WORD = 'ক্ষত্রিয়';
const SIZE = 200;
for (const joined of [false, true]) {
  const width = Math.ceil(create(joined, [900, 900]).setFontSize(SIZE).getTextWidth(WORD));
  const doc = create(joined, [width, SIZE * 1.35]).setFontSize(SIZE);
  doc.text(WORD, 0, SIZE);
  const svg = join(work, 'word.svg');
  execFileSync('pdftocairo', ['-svg', save(doc, 'word.pdf'), svg]);
  const paths = [
    ...readFileSync(svg, 'utf8').matchAll(
      /<path[^>]* d="([^"]+)"|<use xlink:href="#([^"]+)" x="([^"]+)" y="([^"]+)"|<g id="(glyph[^"]+)"/g,
    ),
  ];
  const glyphs = new Map<string, string>();
  let current = '';
  let body = '';
  for (const [, d, use, x, y, id] of paths) {
    if (id) current = id;
    else if (d && current && !glyphs.has(current)) glyphs.set(current, d.trim());
    else if (use) body += `<path transform="translate(${x} ${y})" d="${glyphs.get(use) ?? ''}"/>`;
  }
  if (!body) throw new Error('pdftocairo wrote an SVG file of another kind');
  const file = `docs/.vitepress/theme/words/${joined ? 'joined' : 'broken'}.svg`;
  writeFileSync(file, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${SIZE * 1.35}">${body}</svg>\n`);
  console.log(file);
}

// The invoice of the README.
const [WIDTH, HEIGHT] = [330, 268];
function invoice(joined: boolean): string {
  const doc = create(joined, [WIDTH, HEIGHT]);
  const right = WIDTH - 24;
  doc.setTextColor(39, 52, 139).setFontSize(22).text('ক্রয় চালান', 24, 40);
  doc.setTextColor(28, 33, 64).setFontSize(10.5);
  doc.text('ক্রেতা: ক্ষুদ্র উদ্যোক্তা সংস্থা, কুষ্টিয়া', 24, 64);
  doc.setFillColor(238, 240, 250).rect(24, 80, WIDTH - 48, 22, 'F');
  doc.text('বিবরণ', 32, 95).text('মূল্য', right - 8, 95, { align: 'right' });
  let y = 122;
  for (const [name, price] of [
    ['জামদানি শাড়ি, সূক্ষ্ম বুনন', '৳ ৮,৫০০'],
    ['মিষ্টি দই ও সন্দেশ', '৳ ১,২৩৪'],
    ['স্বাস্থ্য পরীক্ষার ফি', '৳ ২,০০০'],
  ] as const) {
    doc.text(name, 32, y).text(price, right - 8, y, { align: 'right' });
    doc.setDrawColor(214, 218, 236).line(24, y + 9, right, y + 9);
    y += 28;
  }
  doc
    .setFontSize(13)
    .text('সর্বমোট', 32, y + 6)
    .text('৳ ১১,৭৩৪', right - 8, y + 6, { align: 'right' });
  doc
    .setFontSize(9.5)
    .setTextColor(90, 96, 130)
    .text('আমাদের সঙ্গে থাকার জন্য ধন্যবাদ।', 32, y + 34);
  const pdf = save(doc, 'invoice.pdf');
  const png = join(work, joined ? 'joined' : 'broken');
  execFileSync('pdftoppm', ['-r', '144', '-png', '-singlefile', pdf, png]);
  return `${png}.png`;
}

GlobalFonts.registerFromPath('fonts/NotoSans-Regular.ttf', 'Noto Sans');
const SCALE = 2;
const [GAP, TOP] = [24, 40];
const canvas = createCanvas((WIDTH * 2 + GAP * 3) * SCALE, (HEIGHT + TOP + GAP) * SCALE);
const context = canvas.getContext('2d');
context.fillStyle = '#EEF0FA';
context.fillRect(0, 0, canvas.width, canvas.height);
context.font = `${14 * SCALE}px "Noto Sans"`;
for (const [i, joined] of [false, true].entries()) {
  const x = (GAP + i * (WIDTH + GAP)) * SCALE;
  context.fillStyle = joined ? '#27348B' : '#B3202E';
  context.fillText(joined ? 'jsPDF with Jukto' : 'jsPDF alone', x, 26 * SCALE);
  context.drawImage(await loadImage(invoice(joined)), x, TOP * SCALE);
}
writeFileSync('docs/public/before-after.png', canvas.toBuffer('image/png'));
console.log('docs/public/before-after.png');

// The same picture for shared links. Social sites cut the sides off pictures
// wider than 1.91 to 1, so this one has more room above and below.
const preview = createCanvas(canvas.width, 768);
const area = preview.getContext('2d');
area.fillStyle = '#EEF0FA';
area.fillRect(0, 0, preview.width, preview.height);
area.drawImage(canvas, 0, (preview.height - canvas.height) / 2);
writeFileSync('docs/public/link-preview.png', preview.toBuffer('image/png'));
console.log('docs/public/link-preview.png');
