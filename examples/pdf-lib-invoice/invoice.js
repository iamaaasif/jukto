// A Bangla invoice with a table and totals: node invoice.js
import { readFile, writeFile } from 'node:fs/promises';
import { createJukto } from '@jukto/core';
import { attach } from '@jukto/pdf-lib';
import { PDFDocument, rgb } from 'pdf-lib';

const invoice = {
  number: 'INV-2026-0142',
  date: '২৩ ডিসেম্বর ২০২৬',
  seller: ['পদ্মা ক্ষুদ্র উদ্যোগ', '১২/এ মিরপুর রোড, ধানমন্ডি, ঢাকা ১২০৫', 'মোবাইল: ০১৭০০-০০০০০০'],
  buyer: ['ব্রহ্মপুত্র স্টোর্স', 'স্টেশন রোড, ময়মনসিংহ ২২০০'],
  items: [
    { name: 'হাতে বোনা জামদানি শাড়ি', quantity: 2, price: 8500 },
    { name: 'নকশিকাঁথা (বড়), সূক্ষ্ম কাজ', quantity: 1, price: 4200 },
    { name: 'মাটির তৈরি শৌখিন ফুলদানি ও প্রদীপ, উপহারের বাক্সসহ', quantity: 6, price: 350 },
    { name: 'পাটের ব্যাগ (Eco Bag, size L)', quantity: 12, price: 180 },
  ],
  discount: 500,
  vat: 0.075,
};

const digits = new Intl.NumberFormat('bn-BD');
const taka = (amount) => `৳ ${digits.format(Math.round(amount))}`;

const load = (name) => readFile(new URL(`fonts/${name}`, import.meta.url));
const jukto = await createJukto();
jukto.registerFont('Bangla', await load('NotoSansBengali-Regular.ttf'));
// For the letters that the Bangla font does not have.
jukto.registerFont('Latin', await load('NotoSans-Regular.ttf'), { fallback: true });

const pdf = await PDFDocument.create();
pdf.setTitle(`চালান ${invoice.number}`);
pdf.setLanguage('bn');
const text = attach(pdf, jukto);
const page = pdf.addPage([595, 842]);

const [LEFT, RIGHT] = [50, 545];
const GREEN = rgb(0, 0.42, 0.31);
const GREY = rgb(0.4, 0.4, 0.4);
const LINE = rgb(0.85, 0.85, 0.85);
/** Draws text and returns the y below it. */
const write = (value, x, y, options = {}) => {
  const { box } = text.drawText(page, value, { x, y, size: 11, font: 'Bangla', language: 'bn', ...options });
  return box.y;
};
const right = (value, x, y, options) => write(value, x - 200, y, { maxWidth: 200, align: 'right', ...options });

write('চালান', LEFT, 780, { size: 30, color: GREEN });
right(invoice.number, RIGHT, 792);
right(invoice.date, RIGHT, 775, { color: GREY });

write(invoice.seller.join('\n'), LEFT, 735);
write('প্রাপক', 330, 752, { size: 9, color: GREY });
write(invoice.buyer.join('\n'), 330, 735);

const COLUMNS = { quantity: 350, price: 440, total: RIGHT - 10 };
let y = 650;
page.drawRectangle({ x: LEFT, y: y - 10, width: RIGHT - LEFT, height: 26, color: GREEN });
const white = { color: rgb(1, 1, 1) };
write('বিবরণ', LEFT + 10, y, white);
right('পরিমাণ', COLUMNS.quantity, y, white);
right('দর', COLUMNS.price, y, white);
right('মোট', COLUMNS.total, y, white);
y -= 30;

let sum = 0;
for (const { name, quantity, price } of invoice.items) {
  sum += quantity * price;
  right(digits.format(quantity), COLUMNS.quantity, y);
  right(taka(price), COLUMNS.price, y);
  right(taka(quantity * price), COLUMNS.total, y);
  // Long names wrap; lines never break inside a syllable.
  const bottom = write(name, LEFT + 10, y, { maxWidth: 210 });
  page.drawLine({ start: { x: LEFT, y: bottom - 5 }, end: { x: RIGHT, y: bottom - 5 }, color: LINE });
  y = bottom - 22;
}

const taxable = sum - invoice.discount;
const vat = taxable * invoice.vat;
for (const [label, amount] of [
  ['উপমোট', taka(sum)],
  ['ছাড়', `− ${taka(invoice.discount)}`],
  [
    `ভ্যাট (${new Intl.NumberFormat('bn-BD', { style: 'percent', minimumFractionDigits: 1 }).format(invoice.vat)})`,
    taka(vat),
  ],
]) {
  right(label, COLUMNS.price, y, { color: GREY });
  right(amount, COLUMNS.total, y);
  y -= 20;
}
page.drawLine({ start: { x: 330, y: y + 8 }, end: { x: RIGHT, y: y + 8 }, color: GREEN, thickness: 1.5 });
right('সর্বমোট', COLUMNS.price, y - 14, { size: 15 });
right(taka(taxable + vat), COLUMNS.total, y - 14, { size: 15, color: GREEN });

write('অনুগ্রহ করে ১৫ দিনের মধ্যে মূল্য পরিশোধ করুন। আমাদের সঙ্গে থাকার জন্য ধন্যবাদ।', LEFT, 80, { size: 10, color: GREY });

await writeFile('invoice.pdf', await text.save());
console.log('invoice.pdf');
