/**
 * Makes jsPDF's own `text()` correct.
 *
 * @module @jukto/jspdf
 */

import {
  type FontHandle,
  type Jukto,
  type JuktoDocument,
  JuktoError,
  type LayoutOptions,
  type PdfFontResource,
  type PdfValue,
  serializePdfValue,
  textDirection,
} from '@jukto/core';
import type { jsPDF } from 'jspdf';

declare module 'jspdf' {
  interface jsPDF {
    /**
     * Makes a font registered with Jukto available to `setFont()`.
     *
     * @param font A name given to `registerFont()`, or several: later ones fill
     * in characters the first one lacks.
     * @param fontName The name for `setFont()`. Default: the first font's name.
     * @param fontStyle Default `normal`.
     */
    addJuktoFont(
      font: string | readonly string[],
      fontName?: string,
      fontStyle?: string,
      fontWeight?: string | number,
    ): jsPDF;
  }
  interface TextOptionsLight {
    /** OpenType features. Jukto fonts only. */
    features?: LayoutOptions['features'];
    /** BCP 47 language. Jukto fonts only. */
    language?: string;
    /** Paragraph direction. Jukto fonts only. */
    direction?: LayoutOptions['direction'];
  }
}

/** A font as jsPDF stores it. */
interface FontEntry {
  encoding: string;
  isStandardFont: boolean;
  isAlreadyPutted?: boolean;
  objectNumber?: number | string;
}

interface PutFont {
  font: FontEntry;
  out(line: string): string[];
  newObject(): number;
  putStream(options: object): void;
}

/** The parts of a jsPDF document that its types leave out. */
interface Internals {
  internal: {
    scaleFactor: number;
    pageSize: { getWidth(): number };
    getFont(name?: string, style?: string): FontEntry;
    getFontSize(): number;
    getCharSpace(): number | undefined;
    getLineHeightFactor(): number;
    /** Appends to the current page or form and returns its lines. */
    out(line: string): string[];
    output(...args: unknown[]): unknown;
    /** Encrypts strings of an object if the document has a password. */
    getEncryptor(object: number): (text: string) => string;
    pdfEscape(text: string): string;
  };
  __private__: { text(...args: unknown[]): jsPDF };
  isAdvancedAPI(): boolean;
  addFont(...args: unknown[]): string;
  output(...args: unknown[]): unknown;
  save(...args: unknown[]): unknown;
}

interface TextOptions extends Omit<LayoutOptions, 'font' | 'size' | 'align'> {
  align?: LayoutOptions['align'] | null;
  angle?: unknown;
  charSpace?: number;
  horizontalScale?: number;
  lineHeightFactor?: number;
  renderingMode?: number | string | boolean;
}

type Matrix = readonly [number, number, number, number, number, number];
type Method = (this: Internals, ...args: never[]) => unknown;

/** What Jukto keeps for one jsPDF document. */
interface State {
  readonly jukto: Jukto;
  readonly document: JuktoDocument;
  readonly names: Map<FontHandle, string>;
  /** Set while jsPDF writes the file. */
  resources: PdfFontResource[] | undefined;
  /** An object that fonts without glyphs can point to. */
  anyFont: FontEntry | undefined;
  written: boolean;
  /**
   * Lines from `splitTextToSize()` that would run the other way without the
   * rest of their paragraph.
   */
  readonly directions: Map<string, 'ltr' | 'rtl'>;
}

const ENCODING = 'Jukto';
const hosts = new WeakMap<object, { jukto: Jukto }>();
/** By `doc.internal`, which stays the same however the document is called. */
const states = new WeakMap<object, State>();
const juktoFonts = new WeakMap<FontEntry, readonly string[]>();
let adding: readonly string[] = [];

/** Accepts every argument order that `text()` has had. */
function readArguments(args: unknown[]): { text: unknown; x: unknown; y: unknown; options: TextOptions } {
  let [text, x, y, flags, angle, align] = args;
  if (typeof text === 'number' && typeof x === 'number' && (typeof y === 'string' || Array.isArray(y))) {
    [text, x, y] = [y, text, x];
  }
  if (typeof flags === 'object' && flags !== null) return { text, x, y, options: flags };
  if (typeof angle === 'string') [align, angle] = [angle, undefined];
  if (typeof flags === 'string') align = flags;
  if (typeof flags === 'number') angle = flags;
  return { text, x, y, options: { angle, align: align as TextOptions['align'] } };
}

/** What jsPDF writes for a single space; `( )` is where the text goes. */
const BLOCK = /^BT\n\/\S+ (\S+) Tf\n\S+ TL\n([\s\S]*?)((?:\S+ ){2}Td|(?:\S+ ){6}Tm)\n\( \) Tj\nET$/;

const invert = ([a, b, c, d, e, f]: Matrix): Matrix => {
  const det = a * d - b * c;
  return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det];
};
const concat = (m: Matrix): string => `${m.map((n) => Number(n.toFixed(8)) + 0).join(' ')} cm\n`;

const clips = (mode: TextOptions['renderingMode']): boolean =>
  typeof mode === 'number' ? mode >= 4 : typeof mode === 'string' && mode.includes('ForClipping');

function text(doc: Internals, original: Method, fonts: readonly string[], args: unknown[]): jsPDF {
  const { text: input, x, y, options } = readArguments(args);
  const show = (...values: unknown[]) => original.apply(doc, values as never[]) as jsPDF;
  const lines: string[] = Array.isArray(input) ? input : [input];
  // jsPDF reports bad arguments and ignores empty text.
  if (!lines.every((line) => typeof line === 'string') || lines.join('') === '') return show(input, x, y, options);

  const state = states.get(doc.internal) as State;
  // The "advanced" API scales the page, so its units are the page's own.
  const unit = doc.isAdvancedAPI() ? 1 : doc.internal.scaleFactor;
  const size = (doc.internal.getFontSize() / doc.internal.scaleFactor) * unit;
  const charSpace = options.charSpace || doc.internal.getCharSpace();
  const align = options.align || 'left';
  const maxWidth = options.maxWidth || (align === 'justify' ? doc.internal.pageSize.getWidth() : 0);
  const lineHeight = options.lineHeightFactor ?? doc.internal.getLineHeightFactor();
  const { features, language, direction } = options;
  const layoutOptions: LayoutOptions = {
    font: fonts,
    size,
    align,
    lineHeight,
    ...(maxWidth > 0 && { maxWidth: maxWidth * unit }),
    ...(charSpace && { letterSpacing: charSpace * unit }),
    ...(features && { features }),
    ...(language && { language }),
  };
  // Neighbouring lines with the same options are laid out together.
  const groups: { lines: string[]; direction: LayoutOptions['direction']; justifyLastLine: boolean }[] = [];
  lines.forEach((line, i) => {
    const way = direction ?? state.directions.get(line) ?? 'auto';
    // Lines in an array are usually wrapped already, and jsPDF then justifies all but the last.
    const justifyLastLine = align === 'justify' && i < lines.length - 1;
    const group = groups.at(-1);
    if (group?.direction === way && group.justifyLastLine === justifyLastLine) group.lines.push(line);
    else groups.push({ lines: [line], direction: way, justifyLastLine });
  });
  const blocks = groups.map((group) =>
    state.jukto.layout(group.lines.join('\n'), {
      ...layoutOptions,
      direction: group.direction,
      justifyLastLine: group.justifyLastLine,
    }),
  );
  const shiftOf = (width: number): number => (align === 'right' ? width : align === 'center' ? width / 2 : 0);
  const shift = shiftOf((blocks[0] as { width: number }).width);

  // jsPDF draws a space, which gives the colour, the rendering mode and the
  // position for every option, API mode and unit. That is then replaced.
  const target = doc.internal.out('');
  const start = target.length;
  let block: string;
  try {
    show(' ', typeof x === 'number' ? x - shift / unit : x, y, {
      ...options,
      align: 'left',
      maxWidth: 0,
      charSpace: 0,
      horizontalScale: undefined,
      R2L: false,
    });
  } finally {
    block = target[start] ?? '';
    target.length = start - 1;
  }
  const [, , before, position] = BLOCK.exec(block) ?? [];
  if (before === undefined || position === undefined) {
    throw new JuktoError('ENGINE', 'This version of jsPDF writes text in a way that @jukto/jspdf does not know');
  }
  const setup = before.replace(/^\S+ T[cz]\n/gm, '');
  const numbers = position.split(' ').slice(0, -1).map(Number);
  let [originX, originY] = numbers as [number, number];
  let matrix: Matrix | undefined;
  const stretch = options.horizontalScale ?? 1;
  if (numbers.length === 6 || stretch !== 1) {
    const [a, b, c, d, e, f] = (numbers.length === 6 ? numbers : [1, 0, 0, 1, ...numbers]) as unknown as Matrix;
    matrix = [a * stretch, b * stretch, c, d, e, f];
    originX = 0;
    originY = 0;
  }

  let operators = '';
  for (const layout of blocks) {
    const drawn = state.document.drawLayout(layout, originX + shift - shiftOf(layout.width), originY, {
      size,
      fontKey: (font) => {
        let name = state.names.get(font);
        if (!name) {
          name = `Jukto${state.names.size + 1}`;
          state.names.set(font, name);
        }
        return name;
      },
    });
    operators += drawn.operators;
    originY -= layout.lines.length * layout.lineHeight;
  }
  let out = setup + operators;
  // Restoring the graphics state would also undo a clipping path made of text.
  if (matrix) {
    out = clips(options.renderingMode)
      ? concat(matrix) + out + concat(invert(matrix))
      : `q\n${concat(matrix)}${out}Q\n`;
  }
  doc.internal.out(out.trimEnd());
  return doc as unknown as jsPDF;
}

/** Replaces the strings in a value. */
function mapText(value: PdfValue, change: (text: string) => string): PdfValue {
  if (typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((item) => mapText(item, change));
  if ('text' in value) return { text: change(value.text as string) };
  if (!('dict' in value)) return value;
  const entries = Object.entries(value.dict as Record<string, PdfValue>);
  return { dict: Object.fromEntries(entries.map(([key, item]) => [key, mapText(item, change)])) };
}

/** Writes all of the document's Jukto fonts and names them in the page resources. */
function putFonts(
  state: State,
  { getEncryptor, pdfEscape }: Internals['internal'],
  { font, newObject, out, putStream }: PutFont,
): void {
  const numbers = new Map<string, number>();
  const reference = (id: string): string => `${numbers.get(id)} 0 R`;
  const names: string[] = [];
  const resources = state.written ? [] : (state.resources ?? state.document.finalizeSync());
  for (const { objects, root, font: handle } of resources) {
    for (const object of objects) {
      if (numbers.has(object.id)) continue;
      const number = newObject();
      numbers.set(object.id, number);
      const encrypt = getEncryptor(number);
      const write = (value: PdfValue): string =>
        serializePdfValue(
          // jsPDF leaves carriage returns alone, but readers take them for line feeds.
          mapText(value, (text) => pdfEscape(encrypt(text)).replaceAll('\r', '\\r')),
          reference,
        );
      if (object.stream) {
        let data = '';
        for (let i = 0; i < object.stream.length; i += 0x8000) {
          data += String.fromCharCode(...object.stream.subarray(i, i + 0x8000));
        }
        putStream({
          data,
          objectId: number,
          filters: ['FlateEncode'],
          additionalKeyValues: Object.entries(object.dict).map(([key, value]) => ({
            key,
            value: write(value),
          })),
        });
      } else out(write({ dict: object.dict }));
      out('endobj');
    }
    // A CFF font can have several resources: Jukto1, Jukto1_1 and so on.
    const suffix = /_\d+$/.exec(root)?.[0] ?? '';
    names.push(`/${state.names.get(handle)}${suffix} ${numbers.get(root)}`);
  }
  if (!state.written) state.anyFont ??= font;
  state.written = true;
  // jsPDF lists each font as `/<id> <objectNumber> 0 R`. The names used on the
  // pages are not in its table, so they follow the first Jukto font's number.
  const own = state.anyFont === font ? names[0]?.split(' ')[1] : `${state.anyFont?.objectNumber}`.split(' ')[0];
  if (own === undefined) return;
  font.objectNumber = [own, ...names].join(' 0 R ');
  font.isAlreadyPutted = true;
}

function install(api: Record<string, unknown> & { events: unknown[] }, host: { jukto: Jukto }): void {
  const overridden = api.text as Method | undefined;
  const getStringUnitWidth = api.getStringUnitWidth as Method;
  const splitTextToSize = api.splitTextToSize as Method;

  api.addJuktoFont = function (
    this: Internals,
    font: string | readonly string[],
    fontName?: string,
    ...style: string[]
  ) {
    const names = typeof font === 'string' ? [font] : font;
    let state = states.get(this.internal);
    if (!state) {
      const { jukto } = host;
      state = {
        jukto,
        document: jukto.createDocument(),
        names: new Map(),
        resources: undefined,
        anyFont: undefined,
        written: false,
        directions: new Map(),
      };
      states.set(this.internal, state);
    }
    state.jukto.measure('', { font: names, size: 1 });
    adding = names;
    const [fontStyle = 'normal', fontWeight] = style;
    this.addFont(names[0], fontName ?? names[0], fontStyle, fontWeight, ENCODING);
    return this;
  };

  api.text = function (this: Internals, ...args: unknown[]) {
    const original = overridden ?? (this.__private__.text as Method);
    const fonts = juktoFonts.get(this.internal.getFont());
    return fonts ? text(this, original, fonts, args) : original.apply(this, args as never[]);
  };

  api.getStringUnitWidth = function (
    this: Internals,
    content: string,
    options: { font?: FontEntry; fontSize?: number; charSpace?: number } = {},
  ) {
    const fonts = juktoFonts.get(options.font ?? this.internal.getFont());
    if (!fonts) return getStringUnitWidth.call(this, ...([content, options] as never[]));
    const { jukto } = states.get(this.internal) as State;
    const size = options.fontSize || this.internal.getFontSize();
    const letterSpacing = (options.charSpace || this.internal.getCharSpace() || 0) * this.internal.scaleFactor;
    return jukto.measure(content, { font: fonts, size, letterSpacing }).width / size;
  };

  api.splitTextToSize = function (
    this: Internals,
    content: string | string[],
    maxWidth: number,
    options: { fontSize?: number; fontName?: string; fontStyle?: string } = {},
  ) {
    const fonts = juktoFonts.get(this.internal.getFont(options.fontName, options.fontStyle));
    if (!fonts) return splitTextToSize.call(this, ...([content, maxWidth, options] as never[]));
    const { jukto, directions } = states.get(this.internal) as State;
    const { lines } = jukto.layout(Array.isArray(content) ? content.join('\n') : String(content), {
      font: fonts,
      size: options.fontSize || this.internal.getFontSize(),
      letterSpacing: (this.internal.getCharSpace() || 0) * this.internal.scaleFactor,
      maxWidth: maxWidth * this.internal.scaleFactor,
    });
    for (const { text, rtl } of lines) {
      const direction = rtl ? 'rtl' : 'ltr';
      if (textDirection(text) !== direction) directions.set(text, direction);
      else directions.delete(text);
    }
    return lines.map((line) => line.text);
  };

  const on = (event: string, handler: (this: Internals, payload: never) => void) => api.events.push([event, handler]);
  // jsPDF's own handler would look for a font file; it leaves standard fonts alone.
  on('addFont', ({ font }: { font: FontEntry }) => {
    if (font.encoding !== ENCODING) return;
    font.isStandardFont = true;
    juktoFonts.set(font, adding);
  });
  // Errors in jsPDF's event handlers only reach the console, so fonts are built
  // before it starts to write.
  on('initialized', function () {
    const wrap = (owner: { [name: string]: unknown }, name: string) => {
      const write = owner[name] as Method;
      owner[name] = (...args: never[]) => {
        const state = states.get(this.internal);
        if (state) state.resources = state.document.finalizeSync();
        return write.apply(this, args);
      };
    };
    wrap(this as never, 'output');
    wrap(this as never, 'save');
    wrap(this.internal as never, 'output');
  });
  on('buildDocument', function () {
    const state = states.get(this.internal);
    if (state) Object.assign(state, { written: false, anyFont: undefined });
  });
  on('putFont', function (payload: PutFont) {
    const state = states.get(this.internal);
    if (!state) return;
    payload.font.isAlreadyPutted = payload.font.isAlreadyPutted && !juktoFonts.has(payload.font);
    if (juktoFonts.has(payload.font)) putFonts(state, this.internal, payload);
    else state.anyFont ??= payload.font;
  });
}

/**
 * Teaches jsPDF to draw fonts registered with Jukto. Call it once, before
 * creating documents, and wait for it so that only the glyphs in use are
 * embedded.
 *
 * @example
 * await applyJukto(jsPDF, jukto);
 * const doc = new jsPDF();
 * doc.addJuktoFont('Noto Sans Bengali');
 * doc.setFont('Noto Sans Bengali');
 * doc.text('হোসেন স্বাস্থ্য পরীক্ষা', 20, 30);
 */
export function applyJukto(target: { API: unknown }, jukto: Jukto): Promise<void> {
  const api = target.API as Parameters<typeof install>[0];
  const host = hosts.get(api);
  if (host) host.jukto = jukto;
  else {
    const added = { jukto };
    hosts.set(api, added);
    install(api, added);
  }
  const ready = jukto.preload();
  // Callers who do not wait get whole fonts, not a crash.
  ready.catch(() => {});
  return ready;
}
