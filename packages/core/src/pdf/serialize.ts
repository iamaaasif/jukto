import type { PdfValue } from './font-objects.ts';
import { formatNumber } from './number.ts';

/** Writes a value in PDF syntax. `ref` turns an object id into a reference such as `7 0 R`. */
export function serializePdfValue(value: PdfValue, ref: (id: string) => string): string {
  if (typeof value === 'number') return formatNumber(value);
  if (typeof value === 'string') return `/${value}`;
  if (Array.isArray(value)) return `[${value.map((item) => serializePdfValue(item, ref)).join(' ')}]`;
  if ('text' in value) return `(${value.text})`;
  if ('ref' in value) return ref(value.ref as string);
  const entries = Object.entries((value as { dict: Record<string, PdfValue> }).dict);
  return `<<${entries.map(([key, item]) => `/${key} ${serializePdfValue(item, ref)}`).join(' ')}>>`;
}
