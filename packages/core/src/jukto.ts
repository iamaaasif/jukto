import { type DocumentOptions, JuktoDocument } from './document.ts';
import { JuktoError, JuktoFontError } from './errors.ts';
import { Font, type FontHandle } from './fonts/font.ts';
import { layoutText, lineMetrics } from './layout/layout.ts';
import { type ResolvedOptions, resolveOptions } from './layout/options.ts';
import { Paragraph } from './layout/paragraph.ts';
import { cleanText } from './layout/text.ts';
import { Shaper } from './shape/shaper.ts';
import { Subsetter } from './subset/subsetter.ts';
import type {
  JuktoOptions,
  LayoutOptions,
  LayoutResult,
  RegisterFontOptions,
  ShapedLine,
  ShapeOptions,
  TextMetrics,
} from './types.ts';
import { HarfBuzz } from './wasm/harfbuzz.ts';
import { loadModule } from './wasm/source.ts';

const DEFAULT_CACHE_SIZE = 2048;
/** Odd input could give a warning for every character there is. */
const MAX_REPORTED = 100;
const DEFAULT_MAX_FONT_BYTES = 30 * 1024 * 1024;
const DEFAULT_MAX_TEXT_LENGTH = 1_000_000;

const sameBytes = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((v, i) => v === b[i]);

/** Shapes, lays out and measures text with registered fonts. */
export class Jukto {
  readonly #hb: HarfBuzz;
  readonly #shaper: Shaper;
  readonly #options: JuktoOptions;
  readonly #fonts = new Map<string, Font>();
  readonly #fallbacks: Font[] = [];
  #subsetter: Promise<Subsetter> | undefined;
  #loadedSubsetter: Subsetter | undefined;
  #warnedWhole = false;
  readonly #reported = new Set<number>();
  #disposed = false;

  /** @internal Use {@link createJukto}. */
  constructor(hb: HarfBuzz, options: JuktoOptions) {
    this.#hb = hb;
    this.#options = options;
    this.#shaper = new Shaper(hb, options.cacheSize ?? DEFAULT_CACHE_SIZE);
  }

  #check(): void {
    if (this.#disposed) throw new JuktoError('DISPOSED', 'This Jukto instance was disposed');
  }

  #warn(message: string): void {
    (this.#options.onWarning ?? ((m) => console.warn(`[jukto] ${m}`)))(message);
  }

  /** Reports each character once, and no more than {@link MAX_REPORTED} of them. */
  #reportMissing(codePoints: readonly number[]): void {
    for (const codePoint of codePoints) {
      if (this.#reported.size > MAX_REPORTED || this.#reported.has(codePoint)) continue;
      this.#reported.add(codePoint);
      this.#warn(
        this.#reported.size > MAX_REPORTED
          ? 'There are more characters without a glyph; no further ones are reported.'
          : `"${String.fromCodePoint(codePoint)}" (U+${codePoint.toString(16).toUpperCase().padStart(4, '0')}) shows as ` +
              'an empty box: neither the chosen font nor a fallback has it. ' +
              'Register a font that does with { fallback: true }.',
      );
    }
  }

  /**
   * Opens a `.ttf`, `.otf` or `.ttc` font and makes it available by name.
   * Registering the same bytes under the same name again is harmless.
   */
  registerFont(name: string, data: Uint8Array | ArrayBuffer, options: RegisterFontOptions = {}): FontHandle {
    this.#check();
    if (!name) throw new JuktoError('BAD_OPTION', 'A font needs a name');
    const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
    const limit = this.#options.limits?.maxFontBytes ?? DEFAULT_MAX_FONT_BYTES;
    if (bytes.length > limit) {
      throw new JuktoFontError('FONT_TOO_LARGE', `Font "${name}" has ${bytes.length} bytes; the limit is ${limit}`);
    }
    const index = options.index ?? 0;
    let font = this.#fonts.get(name);
    if (font) {
      if (font.index !== index || !sameBytes(font.bytes, bytes)) {
        throw new JuktoFontError('FONT_NAME_TAKEN', `Another font is already registered as "${name}"`);
      }
    } else {
      // Not slice(): that of a Node Buffer returns the same memory.
      font = new Font(this.#hb, name, new Uint8Array(bytes), index);
      if (!font.embedding.allowed) {
        font.close();
        throw new JuktoFontError(
          'FONT_EMBEDDING_RESTRICTED',
          `The licence of font "${name}" does not allow embedding it in a document (OS/2 fsType)`,
        );
      }
      if (font.embedding.previewAndPrint) {
        this.#warn(`Font "${name}" is licensed for preview and print only: documents using it must not be editable`);
      }
      this.#fonts.set(name, font);
    }
    if (options.fallback && !this.#fallbacks.includes(font)) this.#fallbacks.push(font);
    return font;
  }

  /** The font registered under a name, if any. */
  getFont(name: string): FontHandle | undefined {
    return this.#fonts.get(name);
  }

  /**
   * Frees a font. Text that was already drawn with it stays, so documents can
   * still be finished.
   */
  removeFont(name: string): void {
    const font = this.#fonts.get(name);
    if (!font) return;
    this.#fonts.delete(name);
    const fallback = this.#fallbacks.indexOf(font);
    if (fallback >= 0) this.#fallbacks.splice(fallback, 1);
    this.#shaper.forget(font);
    font.close();
  }

  /**
   * A font file with only the given glyphs, which keep their IDs. Documents do
   * this themselves; it is here for PDF writers outside of JavaScript.
   */
  async subsetFont(name: string, glyphs: Iterable<number>): Promise<Uint8Array> {
    const font = this.#fontsFor(name)[0] as Font;
    if (!font.embedding.subsetting) {
      throw new JuktoFontError('FONT_EMBEDDING_RESTRICTED', `The licence of font "${name}" does not allow subsetting`);
    }
    const ids = new Set(glyphs);
    for (const id of ids) {
      if (!Number.isInteger(id) || id < 0 || id >= font.glyphCount) {
        throw new JuktoError('BAD_OPTION', `Font "${name}" has no glyph ${id}`);
      }
    }
    await this.preload();
    return (this.#loadedSubsetter as Subsetter).subset(font.bytes, font.index, ids, font.variable);
  }

  /** How much WebAssembly memory is in use, in bytes. It never shrinks. */
  get memoryBytes(): number {
    return this.#hb.memoryBytes + (this.#loadedSubsetter?.memoryBytes ?? 0);
  }

  #fontsFor(font: string | readonly string[]): Font[] {
    const names = typeof font === 'string' ? [font] : font;
    if (!Array.isArray(names) || names.length === 0)
      throw new JuktoError('BAD_OPTION', 'font must name at least one font');
    const fonts = names.map((name) => {
      const found = this.#fonts.get(name);
      if (!found) throw new JuktoError('FONT_UNKNOWN', `No font is registered as "${name}"; call registerFont() first`);
      return found;
    });
    return [...new Set([...fonts, ...this.#fallbacks])];
  }

  #prepare(text: string, options: LayoutOptions): { text: string; fonts: Font[]; options: ResolvedOptions } {
    this.#check();
    const limit = this.#options.limits?.maxTextLength ?? DEFAULT_MAX_TEXT_LENGTH;
    if (typeof text !== 'string') throw new JuktoError('BAD_OPTION', `text must be a string, got ${typeof text}`);
    if (text.length > limit) {
      throw new JuktoError('TEXT_TOO_LONG', `The text has ${text.length} characters; the limit is ${limit}`);
    }
    return { text: cleanText(text), fonts: this.#fontsFor(options.font), options: resolveOptions(options) };
  }

  /** Shapes one line without wrapping; line breaks become spaces. */
  shape(text: string, options: ShapeOptions): ShapedLine {
    const input = this.#prepare(text, options);
    return new Paragraph(input.text.replaceAll('\n', ' '), input.fonts, input.options, this.#shaper).single();
  }

  /** Wraps and aligns text. */
  layout(text: string, options: LayoutOptions): LayoutResult {
    const input = this.#prepare(text, options);
    return layoutText(input.text, input.fonts, input.options, this.#shaper);
  }

  /** Measures one line; the vertical metrics come from the primary font. */
  measure(text: string, options: ShapeOptions): TextMetrics {
    const { width } = this.shape(text, options);
    return { width, ...lineMetrics(this.#fontsFor(options.font)[0] as Font, options.size) };
  }

  /** Starts collecting text for one PDF. */
  createDocument(options: DocumentOptions = {}): JuktoDocument {
    this.#check();
    const host = {
      layout: (text: string, layoutOptions: LayoutOptions) => this.layout(text, layoutOptions),
      preload: () => this.preload(),
      subsetter: () => {
        this.#check();
        if (!this.#loadedSubsetter && !this.#warnedWhole) {
          this.#warnedWhole = true;
          this.#warn('Whole fonts are embedded because the subsetting binary is not loaded yet; await preload() first');
        }
        return this.#loadedSubsetter;
      },
      reportMissing: (codePoints: readonly number[]) => this.#reportMissing(codePoints),
    };
    return new JuktoDocument(host, options);
  }

  /**
   * Loads the subsetting binary now instead of on the first `finalize()`.
   * PDF libraries that write files synchronously, such as jsPDF, need this to
   * embed only the glyphs in use.
   */
  async preload(): Promise<void> {
    this.#check();
    if (!this.#subsetter) {
      this.#subsetter = loadModule(this.#options.subsetWasm, 'subset').then((module) => Subsetter.create(module));
      // A failed download must not poison later attempts.
      this.#subsetter.catch(() => {
        this.#subsetter = undefined;
      });
    }
    this.#loadedSubsetter = await this.#subsetter;
  }

  /** Lets go of the WebAssembly memory. The instance cannot be used afterwards. */
  dispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    for (const font of this.#fonts.values()) font.close();
    this.#fonts.clear();
    this.#fallbacks.length = 0;
    this.#shaper.clear();
    this.#subsetter = undefined;
    this.#loadedSubsetter = undefined;
    this.#hb.release();
  }
}

/** Loads HarfBuzz and returns an instance ready to register fonts. */
export async function createJukto(options: JuktoOptions = {}): Promise<Jukto> {
  return new Jukto(await HarfBuzz.create(await loadModule(options.wasm, 'shape')), options);
}
