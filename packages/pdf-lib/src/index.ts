/**
 * Draws text into documents made with pdf-lib.
 *
 * @module @jukto/pdf-lib
 */

import {
  type DocumentOptions,
  type DrawResult,
  type FontHandle,
  formatNumber,
  type Jukto,
  type JuktoDocument,
  JuktoError,
  type LayoutOptions,
  type LayoutResult,
  type TextMetrics,
} from '@jukto/core';
import { RawText, toPdfLib } from './objects.ts';
import type { PdfLibColor, PdfLibDocument, PdfLibObject, PdfLibPage, PdfLibRef, PdfLibRotation } from './types.ts';

export type { PdfLibColor, PdfLibDocument, PdfLibPage, PdfLibRotation } from './types.ts';

/** Layout options with pdf-lib's meaning of `lineHeight`. */
export interface TextOptions extends Omit<LayoutOptions, 'lineHeight'> {
  /** Distance between baselines in points, as in pdf-lib. */
  lineHeight?: number;
}

export interface DrawTextOptions extends TextOptions {
  /** Left edge of the text. Defaults to the page's position. */
  x?: number;
  /** Baseline of the first line. Defaults to the page's position. */
  y?: number;
  /** From `rgb()`, `grayscale()` or `cmyk()`. Default black. */
  color?: PdfLibColor;
  /** 0 to 1. */
  opacity?: number;
  /** Turns the text around (x, y). */
  rotate?: PdfLibRotation;
}

/** What was drawn, before any rotation. */
export type DrawnText = Pick<DrawResult, 'box' | 'layout' | 'missing'>;

const list = (...values: number[]): string => values.map(formatNumber).join(' ');

function colorOperator(color: PdfLibColor): string {
  if ('gray' in color) return `${list(color.gray)} g`;
  if ('red' in color) return `${list(color.red, color.green, color.blue)} rg`;
  return `${list(color.cyan, color.magenta, color.yellow, color.key)} k`;
}

function toCore({ lineHeight, ...options }: TextOptions): LayoutOptions {
  return lineHeight === undefined ? options : { ...options, lineHeight: lineHeight / options.size };
}

/** Draws text shaped by Jukto on the pages of one pdf-lib document. */
export class JuktoPdf<D extends PdfLibDocument = PdfLibDocument> {
  readonly #pdf: D;
  readonly #jukto: Jukto;
  readonly #document: JuktoDocument;
  readonly #refs = new Map<string, PdfLibRef>();
  readonly #numbers = new Map<FontHandle, number>();
  /** Graphics states with an opacity, per page. */
  readonly #opacities = new WeakMap<object, Map<number, string>>();
  /** How often the document was written, and when each page got its stream. */
  #flushes = 0;
  readonly #streams = new WeakMap<object, number>();
  #changed = false;
  #written: Promise<void> = Promise.resolve();

  /** @internal Use {@link attach}. */
  constructor(pdf: D, jukto: Jukto, options: DocumentOptions) {
    this.#pdf = pdf;
    this.#jukto = jukto;
    this.#document = jukto.createDocument(options);
    // Everything that writes or copies the document flushes it first.
    const flush = pdf.flush.bind(pdf);
    pdf.flush = async () => {
      await this.finalize();
      this.#flushes++;
      return flush();
    };
  }

  /** Wraps, aligns and draws text. */
  drawText(page: PdfLibPage, text: string, options: DrawTextOptions): DrawnText {
    if (page.doc !== this.#pdf) throw new JuktoError('BAD_OPTION', 'The page belongs to another document');
    const position = page.getPosition();
    const { x = position.x, y = position.y, color, opacity, rotate, ...rest } = options;
    if (opacity !== undefined && !(opacity >= 0 && opacity <= 1)) {
      throw new JuktoError('BAD_OPTION', `opacity must be between 0 and 1, got ${opacity}`);
    }
    const { operators, fonts, box, layout, missing } = this.#document.drawText(text, rotate ? 0 : x, rotate ? 0 : y, {
      ...toCore(rest),
      fontKey: (font) => this.#nameOn(page, font),
    });
    for (const { key, root } of fonts) page.node.setFontDictionary(this.#pdf.context.obj(key), this.#ref(root));
    this.#changed = true;

    let out = 'q\n';
    if (opacity !== undefined) out += `${this.#opacity(page, opacity)} gs\n`;
    out += `${color ? colorOperator(color) : '0 0 0 rg'}\n`;
    if (rotate) {
      const angle = rotate.type === 'degrees' ? (rotate.angle * Math.PI) / 180 : rotate.angle;
      const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
      // Three decimals would bend long lines, so the matrix gets more.
      out += `${[cos, sin, -sin, cos].map((n) => String(Number(n.toFixed(8)) + 0)).join(' ')} ${list(x, y)} cm\n`;
    }
    this.#streamOf(page).push(new RawText(`${out}${operators}Q`));
    return { box: rotate ? { ...box, x: box.x + x, y: box.y + y } : box, layout, missing };
  }

  /** Measures one line. */
  measureText(text: string, options: TextOptions): TextMetrics {
    const metrics = this.#jukto.measure(text, toCore(options));
    return options.lineHeight === undefined ? metrics : { ...metrics, lineHeight: options.lineHeight };
  }

  /** Wraps and aligns text without drawing it. */
  layoutText(text: string, options: TextOptions): LayoutResult {
    return this.#jukto.layout(text, toCore(options));
  }

  /** Writes the fonts into the document. `save()` does this by itself. */
  finalize(): Promise<void> {
    if (this.#changed) {
      this.#changed = false;
      this.#written = this.#written.then(() => this.#write());
      this.#written.catch(() => {
        this.#changed = true;
        this.#written = Promise.resolve();
      });
    }
    return this.#written;
  }

  /** Same as `pdf.save()`, which also works. */
  save(options?: Parameters<D['save']>[0]): Promise<Uint8Array> {
    return this.#pdf.save(options);
  }

  async #write(): Promise<void> {
    const { context } = this.#pdf;
    const objects = new Map((await this.#document.finalize()).flatMap((r) => r.objects.map((o) => [o.id, o])));
    for (const object of objects.values()) {
      context.assign(
        this.#ref(object.id),
        toPdfLib(context, object, (id) => this.#ref(id)),
      );
    }
  }

  #ref(id: string): PdfLibRef {
    let ref = this.#refs.get(id);
    if (!ref) {
      ref = this.#pdf.context.nextRef();
      this.#refs.set(id, ref);
    }
    return ref;
  }

  /**
   * The page's current stream, so that text and shapes keep the order of the
   * calls. pdf-lib ignores what is added to a stream it has written once, so
   * after a save the page gets a new one.
   */
  #streamOf(page: PdfLibPage): { push(operator: RawText): void } {
    const current = this.#flushes === 0 || this.#streams.get(page) === this.#flushes;
    this.#streams.set(page, this.#flushes);
    // Private in the type definitions, but the same in both forks.
    return (
      page as unknown as { getContentStream(useExisting: boolean): { push(operator: RawText): void } }
    ).getContentStream(current);
  }

  /** A name for the font that nothing else on the page uses. */
  #nameOn(page: PdfLibPage, font: FontHandle): string {
    let number = this.#numbers.get(font);
    if (number === undefined) {
      number = this.#numbers.size + 1;
      this.#numbers.set(font, number);
    }
    const own = new Set(this.#refs.values());
    const dictionary = page.node.normalizedEntries().Font;
    const taken: string[] = dictionary
      .entries()
      .filter(([, value]: [PdfLibObject, PdfLibObject]) => !own.has(value))
      .map(([name]: [PdfLibObject]) => String(name).slice(1));
    for (let copy = 0; ; copy++) {
      const name = copy === 0 ? `Jukto${number}` : `Jukto${number}v${copy}`;
      if (!taken.some((other) => other === name || other.startsWith(`${name}_`))) return name;
    }
  }

  #opacity(page: PdfLibPage, opacity: number): string {
    let states = this.#opacities.get(page.node);
    if (!states) {
      states = new Map();
      this.#opacities.set(page.node, states);
    }
    let name = states.get(opacity);
    if (!name) {
      name = String(page.node.newExtGState('GS', this.#pdf.context.obj({ Type: 'ExtGState', ca: opacity })));
      states.set(opacity, name);
    }
    return name;
  }
}

/**
 * Connects a pdf-lib document to Jukto. Works with `pdf-lib` and
 * `@cantoo/pdf-lib`.
 *
 * @example
 * const jk = attach(pdf, jukto);
 * jk.drawText(page, 'বাংলাদেশ', { font: 'Noto Sans Bengali', size: 14, x: 50, y: 700 });
 * const bytes = await pdf.save();
 */
export function attach<D extends PdfLibDocument>(pdf: D, jukto: Jukto, options: DocumentOptions = {}): JuktoPdf<D> {
  return new JuktoPdf(pdf, jukto, options);
}
