import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** Test fonts by the name the corpus uses. */
export const FONT_FILES = {
  'Noto Sans Bengali': 'NotoSansBengali-Regular.ttf',
  'Noto Sans Bengali OTF': 'NotoSansBengali-Regular.otf',
  'Noto Serif Bengali': 'NotoSerifBengali-Regular.ttf',
  'Hind Siliguri': 'HindSiliguri-Regular.ttf',
  'Tiro Bangla': 'TiroBangla-Regular.ttf',
  'Baloo Da 2': 'BalooDa2-VF.ttf',
  'Noto Sans Devanagari': 'NotoSansDevanagari-Regular.ttf',
  'Noto Sans Tamil': 'NotoSansTamil-Regular.ttf',
  'Noto Naskh Arabic': 'NotoNaskhArabic-Regular.ttf',
  'Noto Sans Hebrew': 'NotoSansHebrew-Regular.ttf',
  'Noto Sans Thai': 'NotoSansThai-Regular.ttf',
  'Noto Sans': 'NotoSans-Regular.ttf',
  'Noto Sans KR': 'NotoSansKR-Subset-CID.otf',
  Inter: 'Inter-VF.ttf',
} as const;

export type FontName = keyof typeof FONT_FILES;

export const fontPath = (name: FontName): string =>
  fileURLToPath(new URL(`../../fonts/${FONT_FILES[name]}`, import.meta.url));

export const fontBytes = (name: FontName): Uint8Array => new Uint8Array(readFileSync(fontPath(name)));
