import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createJukto } from '@jukto/core';
import { attach } from '@jukto/pdf-lib';
import { PDFDocument, rgb } from 'pdf-lib';

// One instance for all requests: it remembers shaped words.
let shared;
const jukto = () => {
  shared ??= (async () => {
    const instance = await createJukto();
    instance.registerFont('Bangla', await readFile(join(process.cwd(), 'fonts/NotoSansBengali-Regular.ttf')));
    return instance;
  })();
  return shared;
};

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const name = (searchParams.get('name') ?? 'গ্রাহক').slice(0, 200);
  const amount = Number(searchParams.get('amount') ?? 0);
  if (!Number.isFinite(amount)) return new Response('amount must be a number', { status: 400 });

  const pdf = await PDFDocument.create();
  const text = attach(pdf, await jukto());
  const page = pdf.addPage([300, 220]);
  const line = (value, y, options) =>
    text.drawText(page, value, { x: 24, y, size: 12, font: 'Bangla', language: 'bn', maxWidth: 252, ...options });
  line('অর্থ প্রাপ্তির রসিদ', 180, { size: 20, align: 'center', color: rgb(0, 0.3, 0.55) });
  line(`প্রাপ্ত: ${name}`, 135);
  line(`পরিমাণ: ৳ ${amount.toLocaleString('bn-BD')}`, 95);
  line(`তারিখ: ${new Date().toLocaleDateString('bn-BD', { dateStyle: 'long', timeZone: 'Asia/Dhaka' })}`, 72);
  line('ধন্যবাদান্তে, কর্তৃপক্ষ', 30, { align: 'right', size: 10 });

  return new Response(await text.save(), {
    headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': 'inline; filename="receipt.pdf"' },
  });
}
