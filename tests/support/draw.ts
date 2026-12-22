import { createHash } from 'node:crypto';
import {
  createJukto,
  type FontHandle,
  type Jukto,
  type LayoutOptions,
  serializePdfValue,
} from '../../packages/core/src/index.ts';
import { type CorpusCase, type ExpectedCase, PAGE } from './corpus.ts';
import { FONT_FILES, type FontName, fontBytes } from './fonts.ts';

const NAMES = Object.keys(FONT_FILES) as FontName[];
/** Stable resource names, so operators do not depend on drawing order. */
export const fontKey = (font: FontHandle): string => `J${NAMES.indexOf(font.name as FontName)}`;

export async function corpusJukto(): Promise<Jukto> {
  const jukto = await createJukto();
  for (const name of NAMES) jukto.registerFont(name, fontBytes(name));
  return jukto;
}

export function optionsOf(c: CorpusCase): LayoutOptions {
  const { font, size, language, maxWidth, align, letterSpacing, features } = c;
  return {
    font,
    size,
    language,
    ...(maxWidth === undefined ? {} : { maxWidth }),
    ...(align === undefined ? {} : { align }),
    ...(letterSpacing === undefined ? {} : { letterSpacing }),
    ...(features === undefined ? {} : { features }),
  };
}

/** Everything both writers must agree on, in the form the corpus stores. */
export function describeCase(jukto: Jukto, c: CorpusCase, x: number, y: number): ExpectedCase {
  const result = jukto.createDocument().drawText(c.text, x, y, { ...optionsOf(c), fontKey });
  return {
    id: c.id,
    lines: result.layout.lines.map((line) => ({
      text: line.text,
      x: line.x,
      y: line.y,
      runs: line.runs.map((run) => ({
        font: run.font.name as FontName,
        start: run.start,
        end: run.end,
        script: run.script,
        rtl: run.rtl,
        glyphs: run.glyphs.map((g) => [g.gid, g.cluster, g.xAdvance, g.xOffset, g.yOffset]),
      })),
    })),
    operators: result.operators,
  };
}

/**
 * Fingerprints of the font objects a case ends up with. The PHP writer has to
 * build the same ones, byte for byte.
 */
export async function describeObjects(jukto: Jukto, c: CorpusCase): Promise<Record<string, string>> {
  const doc = jukto.createDocument();
  doc.drawText(c.text, PAGE.x, PAGE.y, { ...optionsOf(c), fontKey });
  const out: Record<string, string> = {};
  for (const { objects } of await doc.finalize()) {
    for (const { id, dict, stream } of objects) {
      const syntax = serializePdfValue({ dict }, (ref) => `${ref} R`);
      out[id] = createHash('sha256')
        .update(`${syntax}\n`)
        .update(stream ?? '')
        .digest('hex')
        .slice(0, 16);
    }
  }
  return out;
}
