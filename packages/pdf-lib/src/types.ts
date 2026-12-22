// The parts of pdf-lib this package uses, written out so that documents of
// both `pdf-lib` and `@cantoo/pdf-lib` fit.

// biome-ignore-start lint/suspicious/noExplicitAny: the two forks have nominally different classes
export type PdfLibObject = any;
export type PdfLibRef = any;

export interface PdfLibContext {
  obj(literal: any): any;
  nextRef(): PdfLibRef;
  assign(ref: any, object: any): void;
  flateStream(contents: Uint8Array): any;
}

/** A `PDFDocument` of `pdf-lib` or `@cantoo/pdf-lib`. */
export interface PdfLibDocument {
  /** @internal */
  readonly context: PdfLibContext;
  /** @internal */
  flush(): Promise<any>;
  /** @internal */
  save(options?: any): Promise<Uint8Array>;
}

/** A `PDFPage` of `pdf-lib` or `@cantoo/pdf-lib`. */
export interface PdfLibPage {
  /** @internal */
  readonly doc: any;
  /** @internal */
  readonly node: {
    normalizedEntries(): { Font: any };
    setFontDictionary(name: any, ref: any): void;
    newExtGState(tag: string, ref: any): any;
  };
  /** @internal */
  getPosition(): { x: number; y: number };
}
// biome-ignore-end lint/suspicious/noExplicitAny: as above

/** What `rgb()`, `grayscale()` and `cmyk()` return. */
export type PdfLibColor =
  | { type: 'RGB' | string; red: number; green: number; blue: number }
  | { type: 'Grayscale' | string; gray: number }
  | { type: 'CMYK' | string; cyan: number; magenta: number; yellow: number; key: number };

/** What `degrees()` and `radians()` return. */
export interface PdfLibRotation {
  type: 'degrees' | 'radians' | string;
  angle: number;
}
