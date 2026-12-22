import { createJukto } from '@jukto/core';
import { applyJukto } from '@jukto/jspdf';
import { jsPDF } from 'jspdf';

const load = async (url) => new Uint8Array(await (await fetch(url)).arrayBuffer());

/** Loads the fonts once; every certificate after that is instant. */
export async function prepare() {
  const jukto = await createJukto();
  jukto.registerFont('Bangla', await load(new URL('./fonts/NotoSansBengali-Regular.ttf', import.meta.url)));
  jukto.registerFont('Tiro', await load(new URL('./fonts/TiroBangla-Regular.ttf', import.meta.url)));
  await applyJukto(jsPDF, jukto);
}

export function certificate(name) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  doc.addJuktoFont('Bangla').addJuktoFont('Tiro');
  const middle = 297 / 2;

  doc.setDrawColor(150, 111, 51).setLineWidth(1.2).rect(10, 10, 277, 190);
  doc.setLineWidth(0.3).rect(13, 13, 271, 184);

  doc.setFont('Tiro').setFontSize(40).setTextColor(110, 80, 30);
  doc.text('সনদপত্র', middle, 48, { align: 'center' });
  doc.setFont('Bangla').setFontSize(14).setTextColor(60);
  doc.text('এই মর্মে প্রত্যয়ন করা যাচ্ছে যে', middle, 70, { align: 'center' });

  doc.setFont('Tiro').setTextColor(0);
  // Make long names fit.
  let size = 34;
  while (doc.setFontSize(size).getTextWidth(name) > 220) size--;
  doc.text(name, middle, 92, { align: 'center' });
  const half = doc.getTextWidth(name) / 2 + 8;
  doc.line(middle - half, 98, middle + half, 98);

  doc.setFont('Bangla').setFontSize(14).setTextColor(60);
  doc.text(
    'তিনি “ওয়েব অ্যাপ্লিকেশন ডেভেলপমেন্ট” বিষয়ক ছয় মাসব্যাপী প্রশিক্ষণ কোর্স কৃতিত্বের সঙ্গে সম্পন্ন করেছেন এবং চূড়ান্ত মূল্যায়নে প্রথম শ্রেণি অর্জন করেছেন।',
    middle,
    115,
    { align: 'center', maxWidth: 200, lineHeightFactor: 1.8 },
  );

  doc.setFontSize(12);
  for (const [x, title] of [
    [70, 'প্রশিক্ষক'],
    [227, 'পরিচালক'],
  ]) {
    doc.line(x - 30, 170, x + 30, 170);
    doc.text(title, x, 178, { align: 'center' });
  }
  return doc;
}
