// An exam result as a PDF that can be searched and copied from.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createJukto } from '@jukto/core';
import { applyJukto } from '@jukto/pdfkit';
import express from 'express';
import PDFDocument from 'pdfkit';

const font = (name) => fileURLToPath(new URL(`fonts/${name}`, import.meta.url));
const jukto = await createJukto();
jukto.registerFont('Heading', await readFile(font('NotoSerifBengali-Regular.ttf')));
// Bangla fonts often have no Latin letters; the grades need some.
jukto.registerFont('Latin', await readFile(font('NotoSans-Regular.ttf')), { fallback: true });
// From here on, PDFKit's own text() writes text that copies correctly.
await applyJukto(PDFDocument, jukto);

const SUBJECTS = [
  ['বাংলা', 85, 'A+'],
  ['ইংরেজি', 78, 'A'],
  ['উচ্চতর গণিত', 92, 'A+'],
  ['পদার্থবিজ্ঞান', 88, 'A+'],
  ['তথ্য ও যোগাযোগ প্রযুক্তি', 95, 'A+'],
  ['বাংলাদেশ ও বিশ্বপরিচয়', 74, 'A'],
];
const digits = (n) => n.toLocaleString('bn-BD');

function result(student) {
  const doc = new PDFDocument({ size: 'A4', margin: 56, lang: 'bn', info: { Title: `ফলাফল: ${student}` } });
  doc.registerFont('Body', font('NotoSansBengali-Regular.ttf'));

  doc.font('Heading').fontSize(24).fillColor('#123f6d').text('মাধ্যমিক পরীক্ষার ফলাফল ২০২৬', { align: 'center' });
  doc.moveDown().font('Body').fontSize(12).fillColor('black');
  doc.text(`পরীক্ষার্থীর নাম: ${student}`);
  doc.text('বিভাগ: বিজ্ঞান        রোল: ১২৩৪৫৬').moveDown();

  const [left, marks, grade] = [56, 340, 440];
  const row = (cells, y, color = 'black') => {
    doc.fillColor(color);
    doc.text(cells[0], left + 8, y, { width: 260 });
    doc.text(cells[1], marks, y, { width: 60, align: 'right' });
    doc.text(cells[2], grade, y, { width: 90, align: 'center' });
  };
  let { y } = doc;
  doc.rect(left, y - 5, 483, 26).fill('#123f6d');
  row(['বিষয়', 'প্রাপ্ত নম্বর', 'গ্রেড'], y, 'white');
  for (const [subject, points, letter] of SUBJECTS) {
    y += 28;
    row([subject, digits(points), letter], y);
    doc
      .moveTo(left, y + 21)
      .lineTo(left + 483, y + 21)
      .lineWidth(0.5)
      .stroke('#d0d0d0');
  }

  const total = SUBJECTS.reduce((sum, [, points]) => sum + points, 0);
  doc
    .fillColor('black')
    .fontSize(14)
    .text(`মোট নম্বর: ${digits(total)}`, left, y + 40);
  doc.fontSize(11).fillColor('#444').moveDown();
  doc.text(
    'মন্তব্য: শিক্ষার্থী সব বিষয়ে উত্তীর্ণ হয়েছে। গণিত ও প্রযুক্তিতে তার দক্ষতা বিশেষভাবে উল্লেখযোগ্য; ইংরেজিতে আরও চর্চা প্রয়োজন।',
    { width: 483, align: 'justify' },
  );
  return doc;
}

const app = express();
app.get('/', (_, response) => response.redirect('/result'));
app.get('/result', (request, response) => {
  const doc = result(String(request.query.name ?? 'মোঃ রাশেদ আহ্‌মেদ চৌধুরী').slice(0, 100));
  response.type('application/pdf');
  doc.pipe(response);
  doc.end();
});

const port = Number(process.env.PORT ?? 3000);
app.listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}/result`));
