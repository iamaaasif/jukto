// Speed against the stored baseline. Fails when something got more than 20 %
// slower. Times are divided by the time of a fixed calculation, so that
// baselines carry over between machines, roughly.
//   pnpm bench            pnpm bench --save
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createJukto } from '@jukto/core';
import { attach } from '@jukto/pdf-lib';
import { PDFDocument } from 'pdf-lib';
import { Bench } from 'tinybench';

const LIMIT = 1.2;
const ROUNDS = 5;
const path = (relative: string): string => fileURLToPath(new URL(relative, import.meta.url));
const stored = path('./bench-baseline.json');
const font = readFileSync(path('../fonts/NotoSansBengali-Regular.ttf'));
const latin = readFileSync(path('../fonts/NotoSans-Regular.ttf'));
const WORDS = 'ক্ষুদ্র উদ্যোক্তার চালান হোসেন স্বাস্থ্য পরীক্ষা মোট বাংলাদেশ প্রতিষ্ঠানের বার্ষিক প্রতিবেদন'.split(' ');
const paragraph = Array.from({ length: 300 }, (_, i) => WORDS[(i * 7) % WORDS.length]).join(' ');

const open = async (cacheSize: number) => {
  const jukto = await createJukto({ cacheSize });
  jukto.registerFont('bn', font);
  jukto.registerFont('latin', latin, { fallback: true });
  await jukto.preload();
  return jukto;
};
const cold = await open(0);
const warm = await open(5000);
const invoice = async (jukto: typeof warm) => {
  const pdf = await PDFDocument.create();
  const jk = attach(pdf, jukto);
  const page = pdf.addPage([595, 842]);
  for (let row = 0; row < 25; row++) {
    const y = 780 - row * 28;
    jk.drawText(page, `${WORDS[row % WORDS.length]} ${WORDS[(row * 3) % WORDS.length]}`, {
      x: 40,
      y,
      size: 11,
      font: 'bn',
    });
    jk.drawText(page, `৳ ${row},২৩৪`, { x: 480, y, size: 11, font: 'bn' });
  }
  await pdf.save();
};

const tasks: Record<string, () => unknown> = {
  // Work of the same kind that never changes: integers, objects and maps.
  calibration: () => {
    const seen = new Map<number, { n: number }>();
    let x = 1;
    for (let i = 0; i < 20_000; i++) {
      x = (x * 48271) % 2147483647;
      seen.set(x % 1000, { n: (seen.get(x % 1000)?.n ?? 0) + 1 });
    }
    return seen;
  },
  'shape one word': () => cold.shape('স্বাস্থ্য', { font: 'bn', size: 12 }),
  'lay out 300 words': () => cold.layout(paragraph, { font: 'bn', size: 12, maxWidth: 400, align: 'justify' }),
  'lay out 300 words again': () => warm.layout(paragraph, { font: 'bn', size: 12, maxWidth: 400, align: 'justify' }),
  'invoice with pdf-lib': () => invoice(warm),
  'register a font': () => {
    cold.registerFont('again', font);
    cold.removeFont('again');
  },
};

/** The best median of a few rounds: other programs can only make it slower. */
async function measure(): Promise<Record<string, number>> {
  const best: Record<string, number> = {};
  for (let round = 0; round < ROUNDS; round++) {
    const bench = new Bench({ time: 150, warmupTime: 50 });
    for (const [name, run] of Object.entries(tasks)) bench.add(name, async () => void (await run()));
    await bench.run();
    for (const task of bench.tasks) {
      const { result } = task;
      if (!('latency' in result)) throw new Error(`"${task.name}" failed`);
      best[task.name] = Math.min(best[task.name] ?? Infinity, result.latency.p50);
    }
  }
  return best;
}

const save = process.argv.includes('--save');
const read = (): Record<string, number> => JSON.parse(readFileSync(stored, 'utf8'));
const slower = (relative: Record<string, number>): boolean =>
  Object.entries(relative).some(([name, ratio]) => ratio > (read()[name] ?? ratio) * LIMIT);

let times = await measure();
let relative: Record<string, number> = {};
// Something else may have kept the machine busy: look again before complaining.
for (let attempt = 0; attempt < 3; attempt++) {
  const { calibration = 1, ...rest } = times;
  relative = Object.fromEntries(Object.entries(rest).map(([name, ms]) => [name, ms / calibration]));
  if (save || !slower(relative)) break;
  const again = await measure();
  times = Object.fromEntries(Object.entries(times).map(([name, ms]) => [name, Math.min(ms, again[name] ?? ms)]));
}
if (save) {
  const rounded = Object.fromEntries(Object.entries(relative).map(([name, n]) => [name, Number(n.toPrecision(3))]));
  writeFileSync(stored, `${JSON.stringify(rounded, null, 2)}\n`);
}
const baseline = read();
for (const [name, ratio] of Object.entries(relative)) {
  const change = ratio / (baseline[name] ?? ratio);
  const slow = change > LIMIT;
  if (slow) process.exitCode = 1;
  console.log(
    `${slow ? 'SLOWER' : 'ok    '} ${name.padEnd(26)} ${(times[name] ?? 0).toFixed(3).padStart(8)} ms, ${((change - 1) * 100).toFixed(0)} %`,
  );
}
