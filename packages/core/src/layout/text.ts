const HARD_BREAK = /\r\n|[\n\r\v\f\u0085\u2028\u2029]/g;
// biome-ignore lint/suspicious/noControlCharactersInRegex: removing them is the point
const CONTROLS = /[\0-\x08\x0e-\x1f\x7f-\x84\x86-\x9f]/g;

/** Makes text safe to shape: `\n` is the only control character left. */
export function cleanText(text: string): string {
  return text.toWellFormed().replace(HARD_BREAK, '\n').replace(/\t/g, ' ').replace(CONTROLS, '');
}
