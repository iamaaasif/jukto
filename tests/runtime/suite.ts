// Runs the built packages over the whole corpus, in any JavaScript runtime.
// Shaping, operators and font objects must equal what the repository stores,
// and the files that pdf-lib and jsPDF write must equal the ones Node writes.
import { createJukto, type Jukto, type JuktoOptions, type LayoutOptions, serializePdfValue } from '@jukto/core';
import { applyJukto } from '@jukto/jspdf';
import { attach } from '@jukto/pdf-lib';
import { jsPDF } from 'jspdf';
import { PDFDocument } from 'pdf-lib';
import type { CorpusCase, ExpectedCase } from '../support/corpus.ts';

export interface SuiteInput {
  cases: CorpusCase[];
  expected: Record<string, ExpectedCase>;
  objects: Record<string, Record<string, string>>;
  page: { width: number; height: number; x: number; y: number };
  /** Font files by name, in the order the stored resource names rely on. */
  fonts: [string, Uint8Array][];
}

export interface SuiteResult {
  checks: number;
  failures: string[];
  /** SHA-256 of the files the libraries wrote. */
  files: Record<string, string>;
}

const hex = async (parts: (string | Uint8Array)[]): Promise<string> => {
  const bytes = new Uint8Array(await new Blob(parts as BlobPart[]).arrayBuffer());
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('');
};

const optionsOf = ({ font, size, language, maxWidth, align, letterSpacing, features }: CorpusCase): LayoutOptions =>
  JSON.parse(JSON.stringify({ font, size, language, maxWidth, align, letterSpacing, features }));

export async function runSuite(input: SuiteInput, sources: JuktoOptions[] = [{}]): Promise<SuiteResult> {
  const { cases, expected, objects, page, fonts } = input;
  const failures: string[] = [];
  const files: Record<string, string> = {};
  let checks = 0;
  const same = (what: string, actual: unknown, wanted: unknown): void => {
    checks++;
    if (JSON.stringify(actual) !== JSON.stringify(wanted)) failures.push(what);
  };

  let jukto!: Jukto;
  for (const source of sources) {
    jukto = await createJukto(source);
    for (const [name, bytes] of fonts) jukto.registerFont(name, bytes);
    const names = fonts.map(([name]) => name);
    for (const c of cases) {
      const doc = jukto.createDocument();
      const fontKey = (font: { name: string }): string => `J${names.indexOf(font.name)}`;
      const result = doc.drawText(c.text, page.x, page.y, { ...optionsOf(c), fontKey });
      const wanted = expected[c.id] as ExpectedCase;
      // Thai breaks between words, and which words there are is up to the runtime.
      if (c.script === 'Thai' && c.maxWidth !== undefined && result.layout.lines.length !== wanted.lines.length)
        continue;
      const lines = result.layout.lines.map((line) => ({
        text: line.text,
        x: line.x,
        y: line.y,
        runs: line.runs.map(({ font, start, end, script, rtl, glyphs }) => ({
          font: font.name,
          start,
          end,
          script,
          rtl,
          glyphs: glyphs.map((g) => [g.gid, g.cluster, g.xAdvance, g.xOffset, g.yOffset]),
        })),
      }));
      same(`${c.id}: shaping and layout`, lines, wanted.lines);
      same(`${c.id}: operators`, result.operators, wanted.operators);
      const fingerprints: Record<string, string> = {};
      for (const resource of await doc.finalize()) {
        for (const { id, dict, stream } of resource.objects) {
          const syntax = serializePdfValue({ dict }, (ref) => `${ref} R`);
          fingerprints[id] = (await hex([`${syntax}\n`, stream ?? ''])).slice(0, 16);
        }
      }
      same(`${c.id}: font objects`, fingerprints, objects[c.id]);
    }
  }

  await applyJukto(jsPDF, jukto);
  const pdf = await PDFDocument.create({ updateMetadata: false });
  const jk = attach(pdf, jukto);
  const doc = new jsPDF({ unit: 'pt', format: [page.width, page.height], orientation: 'landscape' });
  doc.setCreationDate("D:20260101000000+00'00'").setFileId('0'.repeat(32));
  for (const c of cases.filter(({ script }) => script !== 'Thai')) {
    jk.drawText(pdf.addPage([page.width, page.height]), c.text, { ...optionsOf(c), x: page.x, y: page.y });
    doc.addPage([page.width, page.height], 'landscape');
    doc.addJuktoFont(c.font, c.id);
    doc.setFont(c.id).setFontSize(c.size);
    doc.text(c.text, page.x, 50, { language: c.language, ...(c.maxWidth && { maxWidth: c.maxWidth }) });
  }
  files['pdf-lib'] = await hex([await pdf.save()]);
  files.jspdf = await hex([new Uint8Array(doc.output('arraybuffer'))]);
  jukto.dispose();
  return { checks, failures, files };
}
