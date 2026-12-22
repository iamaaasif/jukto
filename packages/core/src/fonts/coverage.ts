/** A set of code points that takes one bit for each, in pages of 256. */
export class CodePointSet {
  readonly #pages = new Map<number, Uint8Array>();

  constructor(codePoints: Uint32Array) {
    let number = -1;
    let page: Uint8Array | undefined;
    for (const cp of codePoints) {
      if (cp >>> 8 !== number || !page) {
        number = cp >>> 8;
        page = this.#pages.get(number) ?? new Uint8Array(32);
        this.#pages.set(number, page);
      }
      const at = (cp & 0xff) >> 3;
      page[at] = (page[at] as number) | (1 << (cp & 7));
    }
  }

  has(codePoint: number): boolean {
    const page = this.#pages.get(codePoint >>> 8);
    return page !== undefined && ((page[(codePoint & 0xff) >> 3] as number) & (1 << (codePoint & 7))) !== 0;
  }
}
