/**
 * Shapes, measures and lays out text, and writes the PDF operators and fonts for it. The adapters build on this package.
 *
 * @module @jukto/core
 */

export type { DocumentOptions, DrawOptions, DrawResult, JuktoDocument, PdfFontResource, UsedFont } from './document.ts';
export { JuktoError, type JuktoErrorCode, JuktoFontError } from './errors.ts';
export type { FontFormat, FontHandle } from './fonts/font.ts';
export { type Direction, textDirection } from './itemize/itemize.ts';
export { splitClusters } from './itemize/script.ts';
export { createJukto, type Jukto } from './jukto.ts';
export type { PdfDict, PdfObject, PdfValue } from './pdf/font-objects.ts';
export { formatNumber } from './pdf/number.ts';
export { serializePdfValue } from './pdf/serialize.ts';
export type {
  Align,
  JuktoOptions,
  LayoutOptions,
  LayoutResult,
  PlacedLine,
  RegisterFontOptions,
  ShapedLine,
  ShapedRun,
  ShapeOptions,
  TextMetrics,
} from './types.ts';
export type { Glyph } from './wasm/harfbuzz.ts';
export type { WasmSource } from './wasm/source.ts';
