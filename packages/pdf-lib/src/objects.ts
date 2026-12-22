import type { PdfObject, PdfValue } from '@jukto/core';
import type { PdfLibContext, PdfLibObject, PdfLibRef } from './types.ts';

/**
 * Text that pdf-lib writes into the file as it is. pdf-lib asks its objects and
 * operators for nothing more than these methods. Building them here means this
 * package imports neither fork, and so works with both.
 */
export class RawText {
  readonly #text: string;

  /** @param text ASCII only. */
  constructor(text: string) {
    this.#text = text;
  }

  clone(): RawText {
    return this;
  }

  toString(): string {
    return this.#text;
  }

  sizeInBytes(): number {
    return this.#text.length;
  }

  copyBytesInto(buffer: Uint8Array, offset: number): number {
    for (let i = 0; i < this.#text.length; i++) buffer[offset + i] = this.#text.charCodeAt(i);
    return this.#text.length;
  }
}

function toValue(context: PdfLibContext, value: PdfValue, refOf: (id: string) => PdfLibRef): PdfLibObject {
  if (typeof value === 'number' || typeof value === 'string') return context.obj(value);
  if (Array.isArray(value)) {
    const array = context.obj([]);
    for (const item of value as readonly PdfValue[]) array.push(toValue(context, item, refOf));
    return array;
  }
  if ('ref' in value) return refOf(value.ref as string);
  if ('text' in value) return new RawText(`(${value.text})`);
  const dict = context.obj({});
  for (const [key, item] of Object.entries((value as { dict: Record<string, PdfValue> }).dict)) {
    dict.set(context.obj(key), toValue(context, item, refOf));
  }
  return dict;
}

/** Turns one of core's neutral objects into pdf-lib's kind. */
export function toPdfLib(context: PdfLibContext, object: PdfObject, refOf: (id: string) => PdfLibRef): PdfLibObject {
  if (!object.stream) return toValue(context, { dict: object.dict }, refOf);
  const stream = context.flateStream(object.stream);
  for (const [key, item] of Object.entries(object.dict)) {
    stream.dict.set(context.obj(key), toValue(context, item, refOf));
  }
  return stream;
}
