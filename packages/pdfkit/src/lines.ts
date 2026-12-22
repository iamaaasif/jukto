import { splitClusters, textDirection } from '@jukto/core';

/** Characters after which PDFKit always starts a new line. */
const BREAK = /[\n\v\f\r\u0085\u2028\u2029]/g;
const SPACE = /\s/;
const SOFT_HYPHEN = '\u00ad';

/**
 * Follows the lines that PDFKit makes of a text. PDFKit draws each of them
 * without saying where it comes from, but its direction depends on the whole
 * paragraph.
 */
export class Source {
  /** Set when everything is drawn. */
  done = false;
  /** Direction of the paragraph of the last line. */
  direction: 'ltr' | 'rtl' | undefined;
  readonly #text: string;
  #at = 0;
  /** Where the current paragraph starts and ends. */
  #start = 0;
  #end = -1;

  /** @param direction Direction of the first paragraph, if it continues an earlier text. */
  constructor(text: string, direction?: 'ltr' | 'rtl') {
    this.#text = text;
    if (!direction) return;
    this.direction = direction;
    this.#end = this.#paragraphEnd(0);
  }

  #paragraphEnd(from: number): number {
    BREAK.lastIndex = from;
    return BREAK.exec(this.#text)?.index ?? this.#text.length;
  }

  /**
   * Finds the next line, and shortens it if PDFKit cut a syllable to make room
   * for the ellipsis. Undefined for text from elsewhere, such as the number of
   * a list item.
   */
  find(line: string, ellipsis: string): { line: string; direction: 'ltr' | 'rtl' } | undefined {
    const text = this.#text;
    let at = this.#at;
    let first = -1;
    let i = 0;
    // PDFKit may have removed spaces.
    for (; i < line.length; i++) {
      if (SPACE.test(line[i] as string)) continue;
      while (at < text.length && SPACE.test(text[at] as string)) at++;
      if (text[at] !== line[i]) break;
      if (first < 0) first = at;
      at++;
    }
    if (first < 0) return undefined;
    if (first >= this.#end) {
      while (this.#end >= 0 && this.#end < first) {
        this.#start = this.#end + 1;
        this.#end = this.#paragraphEnd(this.#start);
      }
      if (this.#end < 0) this.#end = this.#paragraphEnd(0);
      this.direction = textDirection(text.slice(this.#start, this.#end));
    }
    if (ellipsis && at < this.#end && line.slice(i) === ellipsis) {
      const kept = at - this.#start;
      const start = splitClusters(text.slice(this.#start, this.#end)).findLast((offset) => offset <= kept) ?? kept;
      line = line.slice(0, i - (kept - start)) + ellipsis;
    }
    // PDFKit shows a hyphen in its place.
    if (i < line.length && text[at] === SOFT_HYPHEN) at++;
    this.#at = at;
    return { line, direction: this.direction as 'ltr' | 'rtl' };
  }
}

/** The parts of PDFKit's line wrapper used here. */
export interface LineWrapper {
  readonly document: unknown;
  readonly lineWidth: number;
  readonly spaceLeft: number;
  readonly characterSpacing: number;
  readonly wordSpacing: number;
}

/** Words that are wider than their line, the last ones first, and where their clusters end. */
const longWords = new WeakMap<LineWrapper, { word: string; ends: readonly number[] }[]>();
const MAX_LONG_WORDS = 50;

/**
 * Measures for PDFKit's line wrapper. To cut a word that is too wide, it
 * measures shorter and shorter beginnings. One that ends inside a syllable gets
 * the width up to the end of that syllable, so that PDFKit only stops between
 * them.
 */
export function widthForWrapper(wrapper: LineWrapper, text: string, measure: (text: string) => number): number {
  if (text === '') return 0;
  let words = longWords.get(wrapper);
  const long = words?.find(({ word }) => word.length > text.length && word.startsWith(text));
  if (long) {
    const end = long.ends.find((offset) => offset >= text.length) as number;
    const width = measure(long.word.slice(0, end));
    // One syllable has to fit on an empty line, or PDFKit cuts off one character.
    const room = wrapper.spaceLeft - wrapper.characterSpacing - wrapper.wordSpacing;
    return end === long.ends[0] && wrapper.spaceLeft === wrapper.lineWidth ? Math.min(width, room) : width;
  }
  const width = measure(text);
  if (width > wrapper.lineWidth) {
    if (!words) {
      words = [];
      longWords.set(wrapper, words);
    }
    words.unshift({ word: text, ends: [...splitClusters(text).slice(1), text.length] });
    words.length = Math.min(words.length, MAX_LONG_WORDS);
  }
  return width;
}
