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

export interface PdfLibDocument {
  readonly context: PdfLibContext;
  flush(): Promise<any>;
  save(options?: any): Promise<Uint8Array>;
}

export interface PdfLibPage {
  readonly doc: any;
  readonly node: {
    normalizedEntries(): { Font: any };
    setFontDictionary(name: any, ref: any): void;
    newExtGState(tag: string, ref: any): any;
  };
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
