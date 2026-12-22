const MAX_CID = 0xffff;
const MAX_GLYPHS = 0xffff;

/** A glyph placed inside a composite glyph, in font units. */
export interface GlyphPart {
  readonly gid: number;
  readonly x: number;
  readonly y: number;
}

/** A glyph made of others, added to the embedded copy of the font. */
export interface CompositeGlyph {
  readonly parts: readonly GlyphPart[];
  /** Advance in 1/1000 em. */
  readonly width: number;
}

export interface CidEntry {
  /** The font's glyph; for a composite its first part. */
  readonly gid: number;
  /** Index into {@link FontUsage.composites}. */
  readonly composite: number | undefined;
  /** What the glyph copies as. */
  readonly text: string;
  /** Advance in 1/1000 em. */
  readonly width: number;
}

export interface CidCode {
  /** Which of the font's Type0 resources the CID belongs to. */
  readonly resource: number;
  readonly cid: number;
}

export interface FontUsageOptions {
  /** TrueType fonts map any CID to any glyph; CFF fonts fix the CID per glyph. */
  remappable: boolean;
  glyphCount: number;
  /** `false` when the font file must be embedded as it is. */
  composable?: boolean;
  /** The CID of a glyph in a CID-keyed CFF font. */
  cidOf?: ((gid: number) => number) | undefined;
}

const partsKey = (parts: readonly GlyphPart[]): string => parts.map((p) => `${p.gid},${p.x},${p.y}`).join(';');

/** Hands out character IDs for one font in one document. */
export class FontUsage {
  /** CID tables, one per Type0 font resource. */
  readonly resources: Map<number, CidEntry>[] = [];
  /** Every glyph drawn, for subsetting. */
  readonly glyphs = new Set<number>();
  readonly composites: CompositeGlyph[] = [];
  readonly #compositeIds = new Map<string, number>();
  readonly #codes = new Map<string, CidCode>();
  readonly #remappable: boolean;
  readonly #composable: boolean;
  readonly #room: number;
  readonly #cidOf: (gid: number) => number;

  constructor(options: FontUsageOptions) {
    this.#remappable = options.remappable;
    this.#composable = options.remappable && (options.composable ?? true);
    this.#room = MAX_GLYPHS - options.glyphCount;
    this.#cidOf = options.cidOf ?? ((gid) => gid);
  }

  /** Whether these glyphs can be joined into one. */
  canCompose(parts: readonly GlyphPart[]): boolean {
    return this.#composable && (this.composites.length < this.#room || this.#compositeIds.has(partsKey(parts)));
  }

  code(parts: readonly GlyphPart[], text: string, width: number): CidCode {
    const { gid } = parts[0] as GlyphPart;
    // A CFF glyph can only be drawn under one CID per resource. Missing
    // characters all use glyph 0, so they share one text.
    if (!this.#remappable && gid === 0) text = '\ufffd';
    const shape = partsKey(parts);
    const key = `${shape}|${width}|${text}`;
    let code = this.#codes.get(key);
    if (!code) {
      for (const part of parts) this.glyphs.add(part.gid);
      const composite = parts.length > 1 ? this.#compose(shape, parts, width) : undefined;
      const entry = { gid, composite, text, width };
      code = this.#remappable ? this.#append(entry) : this.#place(entry);
      this.#codes.set(key, code);
    }
    return code;
  }

  #compose(key: string, parts: readonly GlyphPart[], width: number): number {
    let id = this.#compositeIds.get(key);
    if (id === undefined) {
      id = this.composites.push({ parts, width }) - 1;
      this.#compositeIds.set(key, id);
    }
    return id;
  }

  #append(entry: CidEntry): CidCode {
    let table = this.resources[this.resources.length - 1];
    if (!table || table.size >= MAX_CID) {
      table = new Map();
      this.resources.push(table);
    }
    const cid = table.size + 1;
    table.set(cid, entry);
    return { resource: this.resources.length - 1, cid };
  }

  #place(entry: CidEntry): CidCode {
    const cid = this.#cidOf(entry.gid);
    let resource = this.resources.findIndex((table) => !table.has(cid));
    if (resource < 0) resource = this.resources.push(new Map()) - 1;
    this.resources[resource]?.set(cid, entry);
    return { resource, cid };
  }
}
