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
  /** Where the objects of the document are. */
  readonly context: PdfLibContext;
  /** Writes embedded fonts and images into the document. */
  flush(): Promise<any>;
  /** Writes the document. */
  save(options?: any): Promise<Uint8Array>;
}

/** A `PDFPage` of `pdf-lib` or `@cantoo/pdf-lib`. */
export interface PdfLibPage {
  /** The document of the page. */
  readonly doc: any;
  /** The dictionary of the page. */
  readonly node: {
    /** The resources of the page, made if there are none yet. */
    normalizedEntries(): { Font: any };
    /** Adds a font to the resources. */
    setFontDictionary(name: any, ref: any): void;
    /** Adds a graphics state, for example for opacity, and returns its name. */
    newExtGState(tag: string, ref: any): any;
  };
  /** Where text without coordinates starts. */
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
