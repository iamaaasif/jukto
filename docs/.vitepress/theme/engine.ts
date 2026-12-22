// What the playground does with text: the same page from a PDF library alone
// and from the library with Jukto. Everything happens in this browser.
import { createJukto, type Jukto } from '@jukto/core';
import wasm from '@jukto/core/harfbuzz.wasm?url';
import subsetWasm from '@jukto/core/harfbuzz-subset.wasm?url';
import { applyJukto } from '@jukto/jspdf';
import { attach } from '@jukto/pdf-lib';
import { jsPDF } from 'jspdf';
import { PDFDocument, rgb } from 'pdf-lib';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import pdfjsWorker from 'pdfjs-dist/legacy/build/pdf.worker.mjs?url';
import baloo from '../../../fonts/BalooDa2-VF.ttf?url';
import hind from '../../../fonts/HindSiliguri-Regular.ttf?url';
import naskh from '../../../fonts/NotoNaskhArabic-Regular.ttf?url';
import latin from '../../../fonts/NotoSans-Regular.ttf?url';
import bengali from '../../../fonts/NotoSansBengali-Regular.ttf?url';
import devanagari from '../../../fonts/NotoSansDevanagari-Regular.ttf?url';
import hebrew from '../../../fonts/NotoSansHebrew-Regular.ttf?url';
import tamil from '../../../fonts/NotoSansTamil-Regular.ttf?url';
import thai from '../../../fonts/NotoSansThai-Regular.ttf?url';
import serifBengali from '../../../fonts/NotoSerifBengali-Regular.ttf?url';
import tiro from '../../../fonts/TiroBangla-Regular.ttf?url';

export type Library = 'jspdf' | 'pdf-lib';

const FILES: Record<string, string> = {
  'Noto Sans Bengali': bengali,
  'Noto Serif Bengali': serifBengali,
  'Tiro Bangla': tiro,
  'Hind Siliguri': hind,
  'Baloo Da 2': baloo,
  'Noto Sans Devanagari': devanagari,
  'Noto Sans Tamil': tamil,
  'Noto Naskh Arabic': naskh,
  'Noto Sans Hebrew': hebrew,
  'Noto Sans Thai': thai,
};
export const FONTS = Object.keys(FILES);

export interface Output {
  pdf?: Uint8Array;
  /** What a PDF reader finds in it. */
  copied?: string;
  error?: string;
}

const LATIN = 'Latin';
const SIZE = 26;
const MARGIN = 28;
const WIDTH = 440;
const LEADING = 1.6;

pdfjs.GlobalWorkerOptions.workerSrc = pdfjsWorker;

let engine: Promise<Jukto> | undefined;
const bytesOf = new Map<string, Promise<Uint8Array>>();

async function download(url: string): Promise<Uint8Array> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} could not be loaded (${response.status})`);
  return new Uint8Array(await response.arrayBuffer());
}

/** Loads the engine once; a failed attempt can be repeated. */
function start(): Promise<Jukto> {
  engine ??= (async () => {
    const [jukto, fallback] = await Promise.all([
      createJukto({ wasm, subsetWasm, onWarning: () => {} }),
      download(latin),
    ]);
    jukto.registerFont(LATIN, fallback, { fallback: true });
    await applyJukto(jsPDF, jukto);
    return jukto;
  })().catch((error: unknown) => {
    engine = undefined;
    throw error;
  });
  return engine;
}

async function fontBytes(jukto: Jukto, name: string): Promise<Uint8Array> {
  let bytes = bytesOf.get(name);
  if (!bytes) {
    bytes = download(FILES[name] as string);
    bytesOf.set(name, bytes);
    bytes.catch(() => bytesOf.delete(name));
  }
  const loaded = await bytes;
  if (!jukto.getFont(name)) jukto.registerFont(name, loaded);
  return loaded;
}

/** Opens a font of the visitor. It stays in memory until the page is closed. */
export async function addFont(file: File): Promise<string> {
  const jukto = await start();
  const bytes = new Uint8Array(await file.arrayBuffer());
  const base = file.name.replace(/\.[^.]*$/, '') || 'Your font';
  let name = base;
  for (let n = 2; bytesOf.has(name) || name in FILES || name === LATIN; n++) name = `${base} ${n}`;
  jukto.registerFont(name, bytes);
  bytesOf.set(name, Promise.resolve(bytes));
  return name;
}

const base64 = (bytes: Uint8Array): string => {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
};

const message = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** Text broken into lines by the library itself, with a page that is high enough. */
const pageHeight = (lines: number): number => MARGIN * 2 + SIZE + (Math.max(lines, 1) - 0.6) * SIZE * LEADING;

async function withJsPdf(text: string, font: string, bytes: Uint8Array, jukto: Jukto | undefined): Promise<Uint8Array> {
  const create = (height: number): jsPDF => {
    const orientation = height > WIDTH ? 'portrait' : 'landscape';
    const doc = new jsPDF({ unit: 'pt', format: [WIDTH, height], orientation });
    if (jukto) doc.addJuktoFont([font, LATIN], 'Text');
    else {
      doc.addFileToVFS('text.ttf', base64(bytes));
      doc.addFont('text.ttf', 'Text', 'normal');
    }
    return doc.setFont('Text').setFontSize(SIZE);
  };
  const maxWidth = WIDTH - MARGIN * 2;
  const lines = create(400).splitTextToSize(text, maxWidth) as string[];
  const doc = create(pageHeight(lines.length));
  const rtl = jukto?.layout(text, { font, size: SIZE, align: 'left', maxWidth }).lines[0]?.runs[0]?.rtl;
  const options = { lineHeightFactor: LEADING, ...(rtl ? { align: 'right' as const } : {}) };
  doc.text(lines, rtl ? WIDTH - MARGIN : MARGIN, MARGIN + SIZE, options);
  return new Uint8Array(doc.output('arraybuffer'));
}

/** What pdf-lib needs for fonts of one's own. It expects a global of a time before async functions. */
async function loadFontkit() {
  await import('regenerator-runtime/runtime.js');
  return (await import('@pdf-lib/fontkit')).default;
}

async function withPdfLib(
  text: string,
  font: string,
  bytes: Uint8Array,
  jukto: Jukto | undefined,
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const maxWidth = WIDTH - MARGIN * 2;
  const color = rgb(0, 0, 0);
  if (jukto) {
    const { lines } = jukto.layout(text, { font, size: SIZE, maxWidth });
    const height = pageHeight(lines.length);
    const drawer = attach(pdf, jukto);
    const y = height - MARGIN - SIZE;
    drawer.drawText(pdf.addPage([WIDTH, height]), text, {
      x: MARGIN,
      y,
      size: SIZE,
      font,
      maxWidth,
      lineHeight: SIZE * LEADING,
      color,
    });
    return drawer.save();
  }
  pdf.registerFontkit(await loadFontkit());
  const embedded = await pdf.embedFont(bytes, { subset: true });
  const rows = text
    .split('\n')
    .reduce((sum, line) => sum + Math.max(1, Math.ceil(embedded.widthOfTextAtSize(line, SIZE) / maxWidth)), 0);
  const height = pageHeight(rows);
  const y = height - MARGIN - SIZE;
  pdf
    .addPage([WIDTH, height])
    .drawText(text, { x: MARGIN, y, size: SIZE, font: embedded, maxWidth, lineHeight: SIZE * LEADING, color });
  return pdf.save();
}

async function output(make: () => Promise<Uint8Array>): Promise<Output> {
  try {
    const pdf = await make();
    return { pdf, copied: await copiedText(pdf) };
  } catch (error) {
    return { error: message(error) };
  }
}

let reader: pdfjs.PDFWorker | undefined;
/** All PDFs share a worker, which is loaded once. */
function open(pdf: Uint8Array) {
  reader ??= new pdfjs.PDFWorker();
  return pdfjs.getDocument({ data: pdf.slice(), worker: reader });
}

async function copiedText(pdf: Uint8Array): Promise<string> {
  const task = open(pdf);
  try {
    const page = await (await task.promise).getPage(1);
    const { items } = await page.getTextContent();
    let text = '';
    for (const item of items) if ('str' in item) text += item.str + (item.hasEOL ? '\n' : '');
    return text.trim();
  } finally {
    await task.destroy();
  }
}

/** Draws the page of a PDF; the canvas gets the pixels the screen has. */
export async function draw(pdf: Uint8Array, canvas: HTMLCanvasElement): Promise<void> {
  const task = open(pdf);
  try {
    const page = await (await task.promise).getPage(1);
    const scale = (Math.max(canvas.clientWidth, 200) / WIDTH) * Math.min(window.devicePixelRatio || 1, 3);
    const viewport = page.getViewport({ scale });
    // Drawn elsewhere first, so that the page does not flicker while typing.
    const buffer = document.createElement('canvas');
    buffer.width = Math.round(viewport.width);
    buffer.height = Math.round(viewport.height);
    await page.render({ canvas: buffer, viewport }).promise;
    canvas.width = buffer.width;
    canvas.height = buffer.height;
    canvas.getContext('2d')?.drawImage(buffer, 0, 0);
  } finally {
    await task.destroy();
  }
}

export async function compare(
  text: string,
  font: string,
  library: Library,
): Promise<{ alone: Output; joined: Output }> {
  const jukto = await start();
  const bytes = await fontBytes(jukto, font);
  const make = library === 'jspdf' ? withJsPdf : withPdfLib;
  const joined = await output(() => make(text, font, bytes, jukto));
  const alone = await output(() => make(text, font, bytes, undefined));
  // So that the other library also works if the connection is lost.
  loadFontkit().catch(() => {});
  return { alone, joined };
}
