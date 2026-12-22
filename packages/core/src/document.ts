import { JuktoError } from './errors.ts';
import type { Font, FontHandle } from './fonts/font.ts';
import { FontUsage } from './pdf/cids.ts';
import { type PdfObject, resourceObjects, sharedObjects } from './pdf/font-objects.ts';
import { writeLine } from './pdf/operators.ts';
import { extractFace } from './subset/sfnt.ts';
import type { Subsetter } from './subset/subsetter.ts';
import { addCompositeGlyphs } from './subset/truetype.ts';
import type { LayoutOptions, LayoutResult, PlacedLine } from './types.ts';

export interface DocumentOptions {
  /** `false` embeds whole fonts and never loads the subsetting binary. */
  subset?: boolean;
}

export interface DrawOptions extends LayoutOptions {
  /**
   * The resource name for a font, for example `F1`. It must give every font a
   * name of its own and always the same one. Extra resources of a font get
   * `_1`, `_2` and so on appended.
   */
  fontKey: (font: FontHandle) => string;
}

/** A font resource that operators refer to by name. */
export interface UsedFont {
  readonly key: string;
  readonly font: FontHandle;
}

export interface DrawResult {
  /** Content-stream operators, ready to append to a page. */
  readonly operators: string;
  /** Every font resource the operators name; the page must list them all. */
  readonly fonts: readonly UsedFont[];
  /** The text box in PDF user space; `y` is its bottom edge. */
  readonly box: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  readonly layout: LayoutResult;
  /** Code points no available font covers. */
  readonly missing: readonly number[];
}

/** A finished font, described without any PDF library's types. */
export interface PdfFontResource extends UsedFont {
  /** The id of the Type0 font in {@link PdfFontResource.objects}. */
  readonly root: string;
  /** Every object the font needs, each after the ones it refers to. */
  readonly objects: readonly PdfObject[];
}

/** @internal What a document needs from its Jukto instance. */
export interface DocumentHost {
  layout(text: string, options: LayoutOptions): LayoutResult;
  subsetter(): Promise<Subsetter>;
}

const KEY = /^[A-Za-z0-9_.-]+$/;

/** A subset tag: six letters that depend only on the font and its glyphs. */
function subsetTag(name: string, usage: FontUsage): string {
  const glyphs = [...usage.glyphs].sort((a, b) => a - b).join();
  const composites = usage.composites.map((c) => c.parts.map((p) => `${p.gid},${p.x},${p.y}`).join(';')).join('|');
  let hash = 0x811c9dc5;
  for (const char of `${name}:${glyphs}:${composites}`) hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193) >>> 0;
  let tag = '';
  for (let i = 0; i < 6; i++) {
    tag += String.fromCharCode(65 + (hash % 26));
    hash = Math.floor(hash / 26);
  }
  return tag;
}

/** Collects the text of one PDF and builds its fonts at the end. */
export class JuktoDocument {
  readonly #host: DocumentHost;
  readonly #subset: boolean;
  readonly #fonts = new Map<Font, { key: string; usage: FontUsage }>();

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
    const used = new Map<string, FontHandle>();
    const keyOf = (font: Font, resource: number): string => {
      const base = (this.#fonts.get(font) as { key: string }).key;
      const key = resource === 0 ? base : `${base}_${resource}`;
      used.set(key, font);
      return key;
    };
    const usageOf = (font: Font): FontUsage => this.#use(font, options.fontKey);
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
    return {
      operators,
      fonts: [...used].map(([key, font]) => ({ key, font })),
      box: { x, y: y + layout.ascent - layout.height, width: layout.width, height: layout.height },
      layout,
      missing: layout.missing,
    };
  }

  #use(font: Font, fontKey: (font: FontHandle) => string): FontUsage {
    let entry = this.#fonts.get(font);
    if (!entry) {
      const key = fontKey(font);
      if (!KEY.test(key)) throw new JuktoError('BAD_OPTION', `"${key}" cannot be a PDF resource name`);
      for (const [other, { key: taken }] of this.#fonts) {
        if (taken === key) {
          throw new JuktoError('BAD_OPTION', `fontKey gave "${key}" to both "${other.name}" and "${font.name}"`);
        }
      }
      const { cids } = font;
      const usage = new FontUsage({
        remappable: font.format === 'truetype',
        glyphCount: font.glyphCount,
        // A licence that forbids subsetting asks for the file as it is.
        composable: font.embedding.subsetting,
        cidOf: cids && ((gid) => cids[gid] ?? 0),
      });
      entry = { key, usage };
      this.#fonts.set(font, entry);
    }
    return entry.usage;
  }

  /**
   * Subsets every font to the glyphs drawn so far and describes the PDF
   * objects to add. Safe to call again after drawing more.
   */
  async finalize(): Promise<PdfFontResource[]> {
    const out: PdfFontResource[] = [];
    for (const [font, { key, usage }] of this.#fonts) {
      const subset = this.#subset && font.embedding.subsetting;
      let file = subset
        ? (await this.#host.subsetter()).subset(font.bytes, font.index, usage.glyphs, font.variable)
        : extractFace(font.bytes, font.index);
      let firstComposite = 0;
      let bbox = font.bbox;
      if (usage.composites.length > 0) {
        const extended = addCompositeGlyphs(file, usage.composites);
        file = extended.bytes;
        firstComposite = extended.firstGid;
        bbox = extended.bbox;
      }
      const baseFont = subset ? `${subsetTag(font.postScriptName, usage)}+${font.postScriptName}` : font.postScriptName;
      const shared = sharedObjects(font, key, baseFont, file, bbox);
      usage.resources.forEach((table, i) => {
        const root = i === 0 ? key : `${key}_${i}`;
        out.push({
          key: root,
          font,
          root,
          objects: [...shared, ...resourceObjects(font, key, root, baseFont, table, firstComposite)],
        });
      });
    }
    return out;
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
