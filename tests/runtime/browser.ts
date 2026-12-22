import { createJukto } from '@jukto/core';
import { applyJukto } from '@jukto/jspdf';
import { jsPDF } from 'jspdf';
import { runSuite, type SuiteInput } from './suite.ts';

const bytesOf = async (url: string): Promise<Uint8Array> => new Uint8Array(await (await fetch(url)).arrayBuffer());

/** What tools/test-browsers.ts calls. */
export const tests = {
  /** The binary next to the script, one given by its address, and the inlined one. */
  suite: async () => {
    const input = (await (await fetch('/input.json')).json()) as SuiteInput;
    input.fonts = await Promise.all(
      input.fonts.map(async ([name]) => [name, await bytesOf(`/font/${name}`)] as [string, Uint8Array]),
    );
    return runSuite(input, [
      {},
      { wasm: '/harfbuzz.wasm', subsetWasm: new URL('/harfbuzz-subset.wasm', location.href) },
      { wasm: 'inline', subsetWasm: 'inline' },
    ]);
  },

  /** A web page turned into a PDF by jsPDF; it calls text() for every word. */
  html: async (markup: string): Promise<void> => {
    const jukto = await createJukto();
    jukto.registerFont('Noto Sans Bengali', await bytesOf('/font/Noto Sans Bengali'));
    await applyJukto(jsPDF, jukto);
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    doc.addJuktoFont('Noto Sans Bengali');
    const element = document.createElement('div');
    element.innerHTML = markup;
    document.body.append(element);
    await doc.html(element, { margin: 20, width: 500, windowWidth: 500 });
    doc.save('page.pdf');
  },
};
Object.assign(globalThis, { tests });
