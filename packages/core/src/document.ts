import { JuktoError, JuktoFontError } from './errors.ts';
import type { Font, FontHandle } from './fonts/font.ts';
import { FontUsage } from './pdf/cids.ts';
import { type PdfObject, resourceObjects, sharedObjects } from './pdf/font-objects.ts';
import { writeLine } from './pdf/operators.ts';
import { extractFace, tableOf } from './subset/sfnt.ts';
import type { Subsetter } from './subset/subsetter.ts';
import { addCompositeGlyphs } from './subset/truetype.ts';
import type { LayoutOptions, LayoutResult, PlacedLine } from './types.ts';

/** Options of {@link Jukto.createDocument}. */
export interface DocumentOptions {
  /** `false` embeds whole fonts and never loads the subsetting binary. */
  subset?: boolean;
}

/** How text looks, and what its fonts are called on the page. */
export interface DrawOptions extends LayoutOptions {
  /**
   * The resource name for a font on the page drawn to, for example `F1`. Every
   * font needs a name of its own. Extra resources of a font get `_1`, `_2` and
   * so on appended.
   */
  fontKey: (font: FontHandle) => string;
}

/** A font resource that operators refer to by name. */
export interface UsedFont {
  /** The name in the operators. */
  readonly key: string;
  /** Which {@link PdfFontResource} it stands for; the same in the whole document. */
  readonly root: string;
  /** The registered font it belongs to. */
  readonly font: FontHandle;
}

/** Drawn text, for an adapter to put on a page. */
export interface DrawResult {
  /** Content-stream operators, ready to append to a page. */
  readonly operators: string;
  /** Every font resource the operators name; the page must list them all. */
  readonly fonts: readonly UsedFont[];
  /** The text box in PDF user space; `y` is its bottom edge. */
  readonly box: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  /** The lines that were drawn. */
  readonly layout: LayoutResult;
  /** Code points no available font covers. */
  readonly missing: readonly number[];
}

/** A finished font, described without any PDF library's types. */
export interface PdfFontResource {
  /** The id of the Type0 font in {@link PdfFontResource.objects}. */
  readonly root: string;
  /** The registered font it belongs to. */
  readonly font: FontHandle;
  /** Every object the font needs, each after the ones it refers to. */
  readonly objects: readonly PdfObject[];
}

/** @internal What a document needs from its Jukto instance. */
export interface DocumentHost {
  layout(text: string, options: LayoutOptions): LayoutResult;
  /** Loads the subsetter. */
  preload(): Promise<void>;
  /** The subsetter, once it is loaded. */
  subsetter(): Subsetter | undefined;
  /** Tells the user about characters that no font has. */
  reportMissing(codePoints: readonly number[]): void;
}

const KEY = /^[A-Za-z0-9_.-]+$/;

/** A subset tag: six letters that depend only on the font and its glyphs. */
function subsetTag(name: string, usage: FontUsage): string {
  const glyphs = [...usage.glyphs].sort((a, b) => a - b).join();
  const composites = usage.composites
    .map((c) => `${c.width}:${c.parts.map((p) => `${p.gid},${p.x},${p.y}`).join(';')}`)
    .join('|');
  let hash = 0x811c9dc5;
  for (const char of `${name}:${glyphs}:${composites}`) hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193) >>> 0;
  let tag = '';
  for (let i = 0; i < 6; i++) {
    tag += String.fromCharCode(65 + (hash % 26));
    hash = Math.floor(hash / 26);
  }
  return tag;
}

/** Asks the host for a font's name and refuses names that would break the page. */
function nameFor(font: Font, fontKey: DrawOptions['fontKey'], taken: ReadonlyMap<Font, string>): string {
  const key = fontKey(font);
  if (!KEY.test(key)) throw new JuktoError('BAD_OPTION', `"${key}" cannot be a PDF resource name`);
  for (const [other, name] of taken) {
    if (name === key)
      throw new JuktoError('BAD_OPTION', `fontKey gave "${key}" to both "${other.name}" and "${font.name}"`);
  }
  return key;
}

/** Collects the text of one PDF and builds its fonts at the end. */
export class JuktoDocument {
  readonly #host: DocumentHost;
  readonly #subset: boolean;
  readonly #fonts = new Map<Font, { id: string; usage: FontUsage }>();

  /** @internal Use {@link Jukto.createDocument}. */
  constructor(host: DocumentHost, options: DocumentOptions = {}) {
    this.#host = host;
    this.#subset = options.subset ?? true;
  }

  /**
   * Lays out text and returns the operators that draw it with its first
   * baseline at (x, y) in PDF user space.
   */
  drawText(text: string, x: number, y: number, options: DrawOptions): DrawResult {
    const layout = this.#host.layout(text, options);
    return this.#draw(layout, x, y, options);
  }

  /** Like {@link drawText}, for text that was laid out before. */
  drawLayout(layout: LayoutResult, x: number, y: number, options: Pick<DrawOptions, 'size' | 'fontKey'>): DrawResult {
    return this.#draw(layout, x, y, options);
  }

  #draw(layout: LayoutResult, x: number, y: number, options: Pick<DrawOptions, 'size' | 'fontKey'>): DrawResult {
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      throw new JuktoError('BAD_OPTION', `The position must be two numbers, got (${x}, ${y})`);
    }
    const names = new Map<Font, string>();
    const used = new Map<string, UsedFont>();
    const keyOf = (font: Font, resource: number): string => {
      const suffix = resource === 0 ? '' : `_${resource}`;
      const key = `${names.get(font) as string}${suffix}`;
      if (!used.has(key)) used.set(key, { key, root: `${this.#use(font).id}${suffix}`, font });
      return key;
    };
    const usageOf = (font: Font): FontUsage => {
      if (!names.has(font)) names.set(font, nameFor(font, options.fontKey, names));
      return this.#use(font).usage;
    };
    let operators = '';
    for (const line of layout.lines) {
      operators += writeLine(
        line as PlacedLine & WriterCompatible,
        x + line.x,
        y + line.y,
        options.size,
        usageOf,
        keyOf,
      );
    }
    this.#host.reportMissing(layout.missing);
    return {
      operators,
      fonts: [...used.values()],
      box: { x, y: y + layout.ascent - layout.height, width: layout.width, height: layout.height },
      layout,
      missing: layout.missing,
    };
  }

  #use(font: Font): { id: string; usage: FontUsage } {
    let entry = this.#fonts.get(font);
    if (!entry) {
      const { cids } = font;
      const usage = new FontUsage({
        remappable: font.format === 'truetype',
        glyphCount: font.glyphCount,
        // A licence that forbids subsetting asks for the file as it is.
        composable: font.embedding.subsetting,
        cidOf: cids && ((gid) => cids[gid] ?? 0),
      });
      entry = { id: `font${this.#fonts.size + 1}`, usage };
      this.#fonts.set(font, entry);
    }
    return entry;
  }

  /**
   * Subsets every font to the glyphs drawn so far and describes the PDF
   * objects to add. Safe to call again after drawing more.
   */
  async finalize(): Promise<PdfFontResource[]> {
    if (this.#subset && [...this.#fonts.keys()].some((font) => font.embedding.subsetting)) await this.#host.preload();
    return this.finalizeSync();
  }

  /**
   * Like {@link finalize}, for PDF libraries that cannot wait. Embeds whole
   * fonts, with a warning, unless {@link Jukto.preload} has finished.
   */
  finalizeSync(): PdfFontResource[] {
    const out: PdfFontResource[] = [];
    for (const [font, { id, usage }] of this.#fonts) {
      const subsetter = this.#subset && font.embedding.subsetting ? this.#host.subsetter() : undefined;
      const subset = subsetter !== undefined;
      const { file, firstComposite, bbox } = fontFile(font, usage, subsetter);
      const baseFont = subset ? `${subsetTag(font.postScriptName, usage)}+${font.postScriptName}` : font.postScriptName;
      const shared = sharedObjects(font, id, baseFont, file, bbox);
      usage.resources.forEach((table, i) => {
        const root = i === 0 ? id : `${id}_${i}`;
        out.push({
          root,
          font,
          objects: [...shared, ...resourceObjects(font, id, root, baseFont, table, firstComposite)],
        });
      });
    }
    return out;
  }
}

/** The font file to embed, with the glyphs that were composed while drawing. */
function fontFile(
  font: Font,
  usage: FontUsage,
  subsetter: Subsetter | undefined,
): { file: Uint8Array; firstComposite: number; bbox: Font['bbox'] } {
  let file = subsetter?.subset(font.bytes, font.index, usage.glyphs, font.variable);
  try {
    file ??= extractFace(font.bytes, font.index);
    if (font.format === 'cff') file = tableOf(file, 'CFF ') as Uint8Array;
    if (usage.composites.length === 0) return { file, firstComposite: 0, bbox: font.bbox };
    const { bytes, firstGid, bbox } = addCompositeGlyphs(file, usage.composites);
    return { file: bytes, firstComposite: firstGid, bbox };
  } catch (cause) {
    // HarfBuzz reads around damaged tables; the code here runs into their end.
    throw new JuktoFontError('FONT_INVALID', `Font "${font.name}" cannot be embedded: its outlines are damaged`, {
      cause,
    });
  }
}

/** Lines come from this package's own layout, so their fonts are {@link Font}s. */
interface WriterCompatible {
  readonly runs: readonly {
    font: Font;
    start: number;
    end: number;
    rtl: boolean;
    glyphs: PlacedLine['runs'][number]['glyphs'];
  }[];
}
