import { createJukto } from '@jukto/core';
import { expect, test } from 'vitest';
import { type FontName, fontBytes } from './support/fonts.ts';
import { rawPdf } from './support/raw-pdf.ts';

const FONTS: FontName[] = ['Noto Sans Bengali', 'Noto Sans Bengali OTF', 'Noto Naskh Arabic', 'Inter'];
const WORDS = 'ক্ষুদ্র উদ্যোক্তার চালান হোসেন স্বাস্থ্য পরীক্ষা মোট ৳ Invoice total السلام عليكم'.split(' ');

test('memory stops growing over 1,000 documents', { timeout: 120_000 }, async () => {
  const jukto = await createJukto({ cacheSize: 200 });
  for (const name of FONTS) jukto.registerFont(name, fontBytes(name));
  let random = 1;
  const next = (n: number): number => {
    random = (random * 48271) % 2147483647;
    return random % n;
  };
  const document = async (): Promise<void> => {
    const doc = jukto.createDocument();
    const text = Array.from({ length: 5 + next(60) }, () => WORDS[next(WORDS.length)]).join(' ');
    const result = doc.drawText(text, 20, 400, {
      font: [FONTS[next(FONTS.length)] as string, ...FONTS],
      size: 8 + next(20),
      maxWidth: 100 + next(300),
      align: 'justify',
      fontKey: (font) => `F${FONTS.indexOf(font.name as FontName)}`,
    });
    expect((await rawPdf(doc, result, [500, 500])).length).toBeGreaterThan(1000);
  };
  for (let i = 0; i < 100; i++) await document();
  const settled = jukto.memoryBytes;
  for (let i = 0; i < 1000; i++) await document();
  expect(jukto.memoryBytes).toBe(settled);

  // Replacing fonts gives their memory back as well.
  for (let i = 0; i < 100; i++) {
    jukto.registerFont('Temporary', fontBytes('Noto Serif Bengali'));
    await document();
    jukto.removeFont('Temporary');
  }
  const afterFonts = jukto.memoryBytes;
  for (let i = 0; i < 200; i++) {
    jukto.registerFont('Temporary', fontBytes('Noto Serif Bengali'));
    jukto.removeFont('Temporary');
  }
  expect(jukto.memoryBytes).toBe(afterFonts);
  jukto.dispose();
});
