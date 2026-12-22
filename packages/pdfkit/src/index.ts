/**
 * Makes PDFKit's own `text()` write text that copies and searches correctly.
 *
 * @module @jukto/pdfkit
 */

import {
  type FontHandle,
  type Jukto,
  type JuktoDocument,
  JuktoError,
  type LayoutOptions,
  type LayoutResult,
  type PdfValue,
  textDirection,
} from '@jukto/core';
import { type LineWrapper, Source, widthForWrapper } from './lines.ts';

declare global {
  namespace PDFKit {
    namespace Mixins {
      interface PDFFont {
        /** Selects fonts registered with Jukto: the first, then fallbacks for characters it lacks. */
        font(names: readonly string[], size?: number): this;
      }
      interface PDFText {
        /**
         * Draws text that Jukto wraps itself, which also works for scripts
         * without spaces, such as Thai. Starts new pages as needed.
         */
        juktoText(text: string, x?: number, y?: number, options?: JuktoTextOptions): this;
        juktoText(text: string, options?: JuktoTextOptions): this;
      }
      interface TextOptions {
        /** Paragraph direction. Default: from the first strong character. Not for fonts that PDFKit draws. */
        direction?: LayoutOptions['direction'];
        /** BCP 47 language. Not for fonts that PDFKit draws. */
        language?: string;
      }
    }
  }
}

/** Options of `juktoText()`; the names are PDFKit's where it has the option. */
export interface JuktoTextOptions {
  /** Wraps lines to this width. Default: up to the right margin. */
  width?: number;
  /** Default `left`; `start` and `end` follow the direction of the text. */
  align?: LayoutOptions['align'];
  /** Extra space between lines, in points. */
  lineGap?: number;
  /** Extra space between clusters, in points. Ignored in joined scripts. */
  characterSpacing?: number;
  /** Extra width for each space, in points. */
  wordSpacing?: number;
  /** OpenType features: PDFKit's list of tags, or an object with a value for each tag. */
  features?: LayoutOptions['features'] | readonly string[];
  /** BCP 47 language. */
  language?: string;
  /** Paragraph direction. Default `auto`, from the first strong character. */
  direction?: LayoutOptions['direction'];
}

/** Options of {@link applyJukto}. */
export interface ApplyOptions {
  /**
   * Whether fonts that PDFKit opens itself (files and buffers) are drawn by
   * Jukto as well, so that their text copies correctly. Default `true`.
   */
  takeOver?: boolean;
  /** Told about fonts that stay with PDFKit. Default `console.warn`. */
  onWarning?: (message: string) => void;
}

interface PdfReference {
  data: unknown;
  end(chunk?: Uint8Array): void;
}

type Features = LayoutOptions['features'] | readonly string[];

/** What PDFKit calls a font. */
interface KitFont {
  readonly id: string;
  readonly name: string;
  readonly ascender: number;
  readonly descender: number;
  readonly xHeight: number;
  readonly capHeight: number;
  readonly lineGap: number;
  lineHeight(size: number, includeGap?: boolean): number;
  widthOfString(text: string, size: number, features?: Features): number;
  encode(text: string, features?: Features): [string[], object[]];
  ref(): PdfReference;
  completeRef?(): PdfReference;
  finalize(): void;
}

/** PDFKit's own class for font files; `font` is a fontkit object. */
interface EmbeddedFont extends KitFont {
  readonly subset?: object;
  readonly font?: {
    layout?: unknown;
    postscriptName?: string;
    variationCoords?: unknown;
    _directoryPos?: number;
    head?: { checkSumAdjustment: number };
    stream?: { buffer: Uint8Array };
  };
}

interface LineOptions extends Omit<JuktoTextOptions, 'width'> {
  width?: number;
  lineWidth?: number;
  horizontalScaling?: number;
  ellipsis?: boolean | string;
}

/** The parts of a PDFKit document used here, private ones included. */
interface KitDocument {
  _font: KitFont;
  _fontSize: number;
  _fontSource: unknown;
  _fontFamily: unknown;
  _lineGap: number;
  _registeredFonts: Record<string, unknown>;
  _fillColor?: unknown[];
  _wrapper?: unknown;
  x: number;
  y: number;
  readonly page: { height: number; fonts: Record<string, unknown>; margins: { top: number }; maxY(): number };
  ref(data?: object): PdfReference;
  addContent(content: string): KitDocument;
  save(): KitDocument;
  restore(): KitDocument;
  transform(...matrix: number[]): KitDocument;
  fillColor(...color: unknown[]): KitDocument;
  fontSize(size: number): KitDocument;
  font(source: unknown, family?: unknown, size?: number): KitDocument;
  continueOnNewPage(): void;
  widthOfString(text: string, options?: LineOptions): number;
  _initOptions(x?: unknown, y?: unknown, options?: object): LineOptions;
  _fragment(text: string, x: number, y: number, options: LineOptions): void;
  _text(text: unknown, ...rest: unknown[]): KitDocument;
  list(items: unknown, ...rest: unknown[]): KitDocument;
  end(): void;
}

interface Host {
  jukto: Jukto;
  options: ApplyOptions;
}

/** What Jukto keeps for one PDFKit document. */
interface State {
  readonly jukto: Jukto;
  readonly document: JuktoDocument;
  readonly names: Map<FontHandle, string>;
  readonly refs: Map<string, PdfReference>;
  readonly fonts: Map<string, JuktoFont>;
  /** Names of the fonts from PDFKit that this document uses. */
  readonly held: Set<string>;
}

/** A font that PDFKit opened, registered with Jukto for the documents that use it. */
interface Adopted {
  readonly bytes: number;
  users: number;
}

/** Bytes of fonts to keep for later documents when no open one uses them. */
const KEEP_BYTES = 32 * 1024 * 1024;

const hosts = new WeakMap<object, Host>();
const states = new WeakMap<object, State>();
const adopted = new WeakMap<object, KitFont>();
/** By name, the least recently used first. */
const registered = new WeakMap<Jukto, Map<string, Adopted>>();
const sources = new WeakMap<object, Source>();
// Documents that are never ended give their fonts back, too.
const abandoned = new FinalizationRegistry<() => void>((release) => release());

/** Registers a font for a document, once for all documents that have the same one. */
function hold({ jukto, held }: State, key: string, bytes: Uint8Array, index: number): void {
  jukto.registerFont(key, bytes, { index });
  if (held.has(key)) return;
  held.add(key);
  const fonts = registered.get(jukto) ?? new Map<string, Adopted>();
  registered.set(jukto, fonts);
  const font = fonts.get(key) ?? { bytes: bytes.length, users: 0 };
  font.users++;
  fonts.delete(key);
  fonts.set(key, font);
}

/** A server that opens the fonts of its customers must not keep them all. */
function release(jukto: Jukto, held: Set<string>): void {
  const fonts = registered.get(jukto);
  if (!fonts) return;
  for (const key of held) (fonts.get(key) as Adopted).users--;
  held.clear();
  const unused = [...fonts].filter(([, font]) => font.users === 0);
  let bytes = unused.reduce((sum, [, font]) => sum + font.bytes, 0);
  for (const [key, font] of unused) {
    if (bytes <= KEEP_BYTES) break;
    bytes -= font.bytes;
    fonts.delete(key);
    jukto.removeFont(key);
  }
}

const featuresOf = (features: Features): LayoutOptions['features'] =>
  Array.isArray(features) ? Object.fromEntries(features.map((tag: string) => [tag, true])) : (features as undefined);

/** Stands in for PDFKit's font classes and measures with Jukto. */
class JuktoFont implements KitFont {
  /** Never written: Jukto names its own resources. */
  readonly id = 'Jukto';
  readonly name: string;
  readonly ascender: number;
  readonly descender: number;
  readonly xHeight: number;
  readonly capHeight: number;
  readonly lineGap: number;
  readonly fonts: readonly string[];
  readonly #jukto: Jukto;
  readonly #base: KitFont | undefined;

  /** @param base The PDFKit font this one replaces; its metrics keep the layout as it was. */
  constructor(jukto: Jukto, fonts: readonly string[], base?: KitFont) {
    this.#jukto = jukto;
    this.#base = base;
    this.fonts = fonts;
    this.name = base?.name ?? (fonts[0] as string);
    const { ascent, descent, lineHeight } = jukto.measure('', { font: fonts, size: 1000 });
    const handle = jukto.getFont(fonts[0] as string) as FontHandle;
    this.ascender = base?.ascender ?? ascent;
    this.descender = base?.descender ?? descent;
    this.lineGap = base?.lineGap ?? lineHeight - ascent + descent;
    this.capHeight = base?.capHeight ?? (handle.capHeight * 1000) / handle.unitsPerEm;
    // Half an em is the usual guess; it only matters for `baseline: 'svg-middle'`.
    this.xHeight = base?.xHeight ?? 500;
  }

  lineHeight(size: number, includeGap = false): number {
    return ((this.ascender + (includeGap ? this.lineGap : 0) - this.descender) / 1000) * size;
  }

  widthOfString(text: string, size: number, features?: Features): number {
    return this.#jukto.measure(text, { font: this.fonts, size, features: featuresOf(features) }).width;
  }

  /** One empty glyph: PDFKit then writes a text block with the position and the word gap. */
  encode(): [string[], object[]] {
    return [['0000'], [{ xAdvance: 0, yAdvance: 0, xOffset: 0, yOffset: 0, advanceWidth: 0 }]];
  }

  ref(): PdfReference {
    if (this.#base) return this.#base.ref();
    throw new JuktoError(
      'BAD_OPTION',
      `Form fields cannot use the Jukto font "${this.name}"; open it with doc.font(<path or buffer>) for them`,
    );
  }

  completeRef(): PdfReference {
    return this.#base?.completeRef?.() ?? this.ref();
  }

  finalize(): void {}
}

function stateOf(doc: KitDocument, host: Host): State {
  let state = states.get(doc);
  if (!state) {
    const { jukto } = host;
    const held = new Set<string>();
    state = { jukto, document: jukto.createDocument(), names: new Map(), refs: new Map(), fonts: new Map(), held };
    states.set(doc, state);
    abandoned.register(doc, () => release(jukto, held));
  }
  return state;
}

/** Gives a font that PDFKit opened to Jukto, if Jukto can read it. */
function adopt(doc: KitDocument, host: Host, kitFont: KitFont): KitFont {
  const { font, subset } = kitFont as EmbeddedFont;
  if (kitFont instanceof JuktoFont || !font || !subset || typeof font.layout !== 'function') return kitFont;
  let replacement = adopted.get(kitFont);
  if (replacement) return replacement;
  replacement = kitFont;
  const state = stateOf(doc, host);
  const name = font.postscriptName ?? 'font';
  try {
    const bytes = font.stream?.buffer;
    if (!bytes || font.variationCoords) throw new JuktoError('BAD_OPTION', 'it is an instance of a variable font');
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let index = 0;
    if (view.getUint32(0) === 0x74746366 /* ttcf */) {
      while (view.getUint32(12 + index * 4) !== font._directoryPos) index++;
    }
    // The same file gets the same name, so a server that opens it for every
    // document registers it once.
    const key = `pdfkit:${name}:${bytes.length}:${index}:${font.head?.checkSumAdjustment}`;
    hold(state, key, bytes, index);
    replacement = state.fonts.get(key) ?? new JuktoFont(state.jukto, [key], kitFont);
    state.fonts.set(key, replacement as JuktoFont);
  } catch (error) {
    if (error instanceof JuktoError && error.code === 'DISPOSED') throw error;
    const warn = host.options.onWarning ?? ((message: string) => console.warn(`[jukto] ${message}`));
    warn(`PDFKit draws "${name}" itself, so its text may not copy correctly: ${(error as Error).message}`);
  }
  adopted.set(kitFont, replacement);
  return replacement;
}

/** Appends core's operators for a layout and lists its fonts on the page. */
function draw(doc: KitDocument, state: State, layout: LayoutResult, x: number, y: number, size: number): void {
  const { operators, fonts } = state.document.drawLayout(layout, x, y, {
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
  for (const { key, root } of fonts) doc.page.fonts[key] ??= refOf(doc, state, root);
  if (operators) doc.addContent(operators.trimEnd());
}

function refOf(doc: KitDocument, state: State, id: string): PdfReference {
  let ref = state.refs.get(id);
  if (!ref) {
    ref = doc.ref();
    state.refs.set(id, ref);
  }
  return ref;
}

/** In PDFKit, strings are names and `String` objects are strings. */
function toKit(value: PdfValue, ref: (id: string) => PdfReference): unknown {
  if (typeof value === 'number' || typeof value === 'string') return value;
  if (Array.isArray(value)) return value.map((item) => toKit(item, ref));
  if ('text' in value) return new String(value.text);
  if ('ref' in value) return ref(value.ref as string);
  const dict = (value as { dict: Record<string, PdfValue> }).dict;
  return Object.fromEntries(Object.entries(dict).map(([key, item]) => [key, toKit(item, ref)]));
}

function writeFonts(doc: KitDocument, state: State): void {
  const done = new Set<string>();
  for (const { objects } of state.document.finalizeSync()) {
    for (const { id, dict, stream } of objects) {
      if (done.has(id)) continue;
      done.add(id);
      const ref = refOf(doc, state, id);
      ref.data = toKit({ dict }, (other) => refOf(doc, state, other));
      ref.end(stream);
    }
  }
}

/** Runs PDFKit's `_fragment`, which draws decorations and links, but replaces its text. */
function fragment(
  doc: KitDocument,
  original: KitDocument['_fragment'],
  state: State,
  text: string,
  x: number,
  y: number,
  options: LineOptions,
): void {
  const { fonts: names } = doc._font as JuktoFont;
  let line = text.replace(/\n/g, '');
  const place = sources.get(doc)?.find(line, options.ellipsis === true ? '…' : options.ellipsis || '');
  if (place) line = place.line;
  const direction = options.direction ?? place?.direction ?? textDirection(line);
  // PDFKit places a line by its width without the spaces at the end, which are on the left here.
  if (direction === 'rtl') line = line.trimEnd();
  const pageFonts = doc.page.fonts;
  const block: string[] = [];
  let inside = false;
  doc.addContent = (content) => {
    if (content === 'BT') inside = true;
    if (!inside) return Object.getPrototypeOf(doc).addContent.call(doc, content);
    block.push(content);
    if (content === 'ET') {
      inside = false;
      showBlock();
    }
    return doc;
  };
  const showBlock = (): void => {
    const find = (pattern: RegExp): string[] | undefined =>
      block.map((line) => pattern.exec(line)).find(Boolean) ?? undefined;
    const position = find(/^1 0 0 1 (\S+) (\S+) Tm$/);
    if (!position) {
      throw new JuktoError('ENGINE', 'This version of PDFKit writes text in a way that @jukto/pdfkit does not know');
    }
    const [, left, baseline] = position;
    const mode = find(/^\d Tr$/)?.[0];
    const scaling = (options.horizontalScaling ?? 100) / 100;
    const size = doc._fontSize;
    const layoutOptions: LayoutOptions = {
      font: names,
      size,
      align: 'left',
      features: featuresOf(options.features),
      letterSpacing: options.characterSpacing ?? 0,
      ...(options.language && { language: options.language }),
      direction,
    };
    // PDFKit hides the word gap in the first glyph's advance.
    const gap = find(/^\[<0000> ([^\s\]]+)/)?.[1];
    let wordSpacing = 0;
    if (gap && Number(gap) !== 0) {
      const words = line.trim().split(/\s+/);
      line = words.join(' ');
      if (options.align === 'justify' && options.width && words.length > 1) {
        const width = state.jukto.measure(line, layoutOptions).width;
        wordSpacing = Math.max(0, ((options.lineWidth as number) / scaling - width) / (words.length - 1));
      } else {
        wordSpacing =
          (-Number(gap) * size) / 1000 -
          state.jukto.measure(' ', layoutOptions).width -
          (layoutOptions.letterSpacing ?? 0);
      }
    }
    const layout = state.jukto.layout(line, { ...layoutOptions, wordSpacing });
    if (mode) doc.addContent(mode);
    if (scaling === 1) draw(doc, state, layout, Number(left), Number(baseline), size);
    else {
      doc.addContent(`${scaling} 0 0 1 ${left} ${baseline} cm`);
      draw(doc, state, layout, 0, 0, size);
    }
  };
  // PDFKit lists the current font on the page; this one has no object.
  pageFonts.Jukto = true;
  try {
    original.call(doc, text, x, y, options);
  } finally {
    delete pageFonts.Jukto;
    delete (doc as Partial<KitDocument>).addContent;
  }
}

function juktoText(doc: KitDocument, state: State, text: string, options: LineOptions): void {
  const { _font: font, _fontSize: size } = doc;
  if (!(font instanceof JuktoFont)) {
    throw new JuktoError('BAD_OPTION', `juktoText() needs a font Jukto can draw, and "${font.name}" is not one`);
  }
  const step = font.lineHeight(size, true) + (options.lineGap ?? doc._lineGap ?? 0);
  const layout = state.jukto.layout(`${text}`, {
    font: font.fonts,
    size,
    ...(options.width !== undefined && { maxWidth: options.width }),
    ...(options.align && { align: options.align }),
    features: featuresOf(options.features),
    letterSpacing: options.characterSpacing ?? 0,
    wordSpacing: options.wordSpacing ?? 0,
    ...(options.language && { language: options.language }),
    ...(options.direction && { direction: options.direction }),
  });
  const { x } = doc;
  for (const line of layout.lines) {
    if (doc.y + font.lineHeight(size, true) > doc.page.maxY()) {
      doc.continueOnNewPage();
      if (doc._fillColor) doc.fillColor(...doc._fillColor);
      doc.x = x;
      doc.y = doc.page.margins.top;
    }
    const { height } = doc.page;
    doc.save().transform(1, 0, 0, -1, 0, height);
    const baseline = height - doc.y - (font.ascender / 1000) * size;
    draw(doc, state, { ...layout, lines: [{ ...line, y: 0 }] }, doc.x, baseline, size);
    doc.restore();
    doc.y += step;
  }
}

function install(proto: KitDocument, host: Host): void {
  const { font, _fragment, _text, list, widthOfString, end } = proto;

  /** Remembers the text while PDFKit breaks it into lines. */
  const follow = (doc: KitDocument, text: string, draw: () => KitDocument): KitDocument => {
    // A handler for new pages may write something in the middle of a text.
    const outer = sources.get(doc);
    const source = new Source(text, doc._wrapper ? outer?.direction : undefined);
    sources.set(doc, source);
    try {
      return draw();
    } finally {
      source.done = true;
      if (outer && !outer.done) sources.set(doc, outer);
    }
  };

  proto._text = function (text, ...rest) {
    return follow(this, `${text ?? ''}`, () => _text.call(this, text, ...rest));
  };

  proto.list = function (items, ...rest) {
    const text = Array.isArray(items) ? items.flat(Number.POSITIVE_INFINITY).join('\n') : '';
    return follow(this, text, () => list.call(this, items, ...rest));
  };

  proto.font = function (source, family, size) {
    const names = typeof source === 'string' ? [source] : source;
    const byName =
      Array.isArray(names) &&
      !(typeof source === 'string' && (this._registeredFonts[source] || !host.jukto.getFont(source)));
    if (!byName) {
      font.call(this, source, family, size);
      if (host.options.takeOver !== false) this._font = adopt(this, host, this._font);
      return this;
    }
    const points = typeof family === 'number' ? family : size;
    if (points != null) this.fontSize(points);
    this._fontSource = source;
    this._fontFamily = null;
    const { fonts, jukto } = stateOf(this, host);
    const key = names.join('\n');
    const known = fonts.get(key) ?? new JuktoFont(jukto, names);
    fonts.set(key, known);
    this._font = known;
    return this;
  };

  proto.widthOfString = function (text, options = {}) {
    if (!(this._font instanceof JuktoFont)) return widthOfString.call(this, text, options);
    const { jukto } = stateOf(this, host);
    const shape = {
      font: this._font.fonts,
      size: this._fontSize,
      features: featuresOf(options.features),
      letterSpacing: options.characterSpacing ?? 0,
    };
    const measure = (part: string): number =>
      (jukto.measure(part, shape).width * (options.horizontalScaling || 100)) / 100;
    // The line wrapper passes itself as the options.
    const wrapper = options as Partial<LineWrapper>;
    return wrapper.document === this ? widthForWrapper(wrapper as LineWrapper, `${text}`, measure) : measure(`${text}`);
  };

  proto._fragment = function (text, x, y, options) {
    if (!(this._font instanceof JuktoFont) || `${text}`.replace(/\n/g, '') === '') {
      return _fragment.call(this, text, x, y, options);
    }
    fragment(this, _fragment, stateOf(this, host), `${text}`, x, y, options);
  };

  (proto as unknown as { juktoText: unknown }).juktoText = function (
    this: KitDocument,
    text: string,
    x?: unknown,
    y?: unknown,
    options?: object,
  ) {
    juktoText(this, stateOf(this, host), text, this._initOptions(x, y, options));
    return this;
  };

  proto.end = function () {
    const state = states.get(this);
    if (state) {
      writeFonts(this, state);
      release(state.jukto, state.held);
    }
    return end.call(this);
  };
}

/**
 * Teaches PDFKit to draw with Jukto. Call it once and wait for it before
 * creating documents. Existing code then works as before, and its text copies
 * correctly. Fonts registered with Jukto are also available by name.
 *
 * @example
 * await applyJukto(PDFDocument, jukto);
 * const doc = new PDFDocument();
 * doc.font('NotoSansBengali.ttf').text('হোসেন স্বাস্থ্য পরীক্ষা');
 */
export function applyJukto(target: { prototype: object }, jukto: Jukto, options: ApplyOptions = {}): Promise<void> {
  const proto = target.prototype as KitDocument;
  const host = hosts.get(proto);
  if (host) Object.assign(host, { jukto, options });
  else {
    const added = { jukto, options };
    hosts.set(proto, added);
    install(proto, added);
  }
  const ready = jukto.preload();
  // Callers who do not wait get whole fonts, not a crash.
  ready.catch(() => {});
  return ready;
}
