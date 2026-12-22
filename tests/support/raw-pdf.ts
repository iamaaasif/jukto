import type { DrawResult, JuktoDocument, PdfObject, PdfValue } from '@jukto/core';

const encoder = new TextEncoder();

/** Writes a complete one-page PDF from core's output, with no PDF library involved. */
export async function rawPdf(
  doc: JuktoDocument,
  drawn: DrawResult | readonly DrawResult[],
  size: [number, number],
): Promise<Uint8Array> {
  const results = [drawn].flat() as DrawResult[];
  const resources = await doc.finalize();
  const objects = new Map<string, PdfObject>();
  for (const r of resources) for (const o of r.objects) objects.set(o.id, o);
  const content = encoder.encode(results.map((r) => r.operators).join(''));
  const numbers = new Map([...objects.keys()].map((id, i) => [id, i + 5]));

  const write = (value: PdfValue): string => {
    if (typeof value === 'number') return String(value);
    if (typeof value === 'string') return `/${value}`;
    if (Array.isArray(value)) return `[${value.map(write).join(' ')}]`;
    if ('text' in value) return `(${value.text})`;
    if ('ref' in value) return `${numbers.get(value.ref as string)} 0 R`;
    return `<<${Object.entries((value as { dict: Record<string, PdfValue> }).dict)
      .map(([k, v]) => `/${k} ${write(v)}`)
      .join(' ')}>>`;
  };
  const names = new Map(results.flatMap((r) => r.fonts.map((f) => [f.key, f.root])));
  const fonts = [...names].map(([key, root]) => `/${key} ${numbers.get(root)} 0 R`).join(' ');
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const push = (data: string | Uint8Array) => {
    const bytes = typeof data === 'string' ? encoder.encode(data) : data;
    parts.push(bytes);
    length += bytes.length;
  };
  const object = (n: number, dict: string, stream?: Uint8Array) => {
    offsets[n] = length;
    push(`${n} 0 obj\n${stream ? dict.replace(/>>$/, ` /Length ${stream.length}>>`) : dict}\n`);
    if (stream) {
      push('stream\n');
      push(stream);
      push('\nendstream\n');
    }
    push('endobj\n');
  };
  push('%PDF-1.7\n%\u00e2\u00e3\u00cf\u00d3\n');
  object(1, '<</Type /Catalog /Pages 2 0 R>>');
  object(2, '<</Type /Pages /Kids [3 0 R] /Count 1>>');
  object(
    3,
    `<</Type /Page /Parent 2 0 R /MediaBox [0 0 ${size.join(' ')}] /Contents 4 0 R /Resources <</Font <<${fonts}>>>>>>`,
  );
  object(4, '<<>>', content);
  for (const o of objects.values()) object(numbers.get(o.id) as number, write({ dict: o.dict }), o.stream);
  const xref = length;
  push(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
  for (let i = 1; i < offsets.length; i++) push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  push(`trailer\n<</Size ${offsets.length} /Root 1 0 R>>\nstartxref\n${xref}\n%%EOF\n`);

  const out = new Uint8Array(length);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}
