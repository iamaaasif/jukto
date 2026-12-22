// An Arabic receipt from a Cloudflare Worker.
import { createJukto } from '@jukto/core';
import wasm from '@jukto/core/harfbuzz.wasm';
import subsetWasm from '@jukto/core/harfbuzz-subset.wasm';
import { attach } from '@jukto/pdf-lib';
import { PDFDocument, rgb } from 'pdf-lib';
import arabic from './fonts/NotoNaskhArabic-Regular.ttf';
import latin from './fonts/NotoSans-Regular.ttf';

let shared;
const jukto = () => {
  // Workers cannot compile WebAssembly while running, so it comes as a module.
  shared ??= createJukto({ wasm, subsetWasm }).then((instance) => {
    instance.registerFont('Arabic', arabic);
    instance.registerFont('Latin', latin, { fallback: true });
    return instance;
  });
  return shared;
};

const ITEMS = [
  ['قهوة عربية مع الهيل', 2, 18],
  ['كعكة التمر والجوز', 1, 24.5],
  ['عصير برتقال طازج (Large)', 3, 15],
];
const VAT = 0.15;

export default {
  async fetch() {
    const pdf = await PDFDocument.create();
    pdf.setTitle('إيصال');
    pdf.setLanguage('ar');
    const text = attach(pdf, await jukto());
    const page = pdf.addPage([320, 400]);
    const write = (value, y, options) =>
      text.drawText(page, value, { x: 24, y, size: 12, font: 'Arabic', language: 'ar', maxWidth: 272, ...options });
    const row = (label, value, y, options) => {
      // Right-to-left text starts at the right edge of its box.
      write(label, y, options);
      write(value, y, { align: 'left', ...options });
    };
    const riyal = (amount) =>
      `${amount.toLocaleString('ar-SA', { style: 'decimal', minimumFractionDigits: 2, maximumFractionDigits: 2 })} ر.س`;
    const rule = (y) =>
      page.drawLine({ start: { x: 24, y }, end: { x: 296, y }, color: rgb(0.7, 0.7, 0.7), dashArray: [3, 3] });

    write('مقهى الياسمين', 355, { size: 22, align: 'center', color: rgb(0.45, 0.2, 0.1) });
    write('إيصال ضريبي مبسّط، رقم ١٠٤٢', 330, { align: 'center' });
    rule(312);
    let y = 288;
    let total = 0;
    for (const [name, quantity, price] of ITEMS) {
      row(`${name} × ${quantity.toLocaleString('ar-SA')}`, riyal(quantity * price), y);
      total += quantity * price;
      y -= 26;
    }
    rule(y + 10);
    const vat = Math.round(total * VAT * 100) / 100;
    row('المجموع', riyal(total), y - 14);
    row('ضريبة القيمة المضافة (١٥٪)', riyal(vat), y - 38);
    row('الإجمالي', riyal(total + vat), y - 70, { size: 16 });
    write('شكرًا لزيارتكم، ونتمنى لكم يومًا سعيدًا', 40, { align: 'center', size: 11 });

    return new Response(await text.save(), { headers: { 'Content-Type': 'application/pdf' } });
  },
};
