import { readFileSync } from 'node:fs';
import { loadCorpus, loadExpected, objectsUrl, PAGE } from '../support/corpus.ts';
import { FONT_FILES, type FontName, fontBytes } from '../support/fonts.ts';
import type { SuiteInput, SuiteResult } from './suite.ts';

/** Everything the suite needs, read from the repository. */
export function readInput(): SuiteInput {
  const cases = loadCorpus();
  return {
    cases,
    expected: Object.fromEntries(cases.map(({ id }) => [id, loadExpected(id)])),
    objects: JSON.parse(readFileSync(objectsUrl, 'utf8')),
    page: PAGE,
    fonts: (Object.keys(FONT_FILES) as FontName[]).map((name) => [name, fontBytes(name)]),
  };
}

/** Prints the outcome in one line and says whether everything passed. */
export function report(runtime: string, { checks, failures, files }: SuiteResult, reference?: SuiteResult): boolean {
  const problems = [...failures];
  for (const [library, hash] of Object.entries(reference?.files ?? {})) {
    if (files[library] !== hash) problems.push(`${library} writes another file than in Node`);
  }
  console.log(`${problems.length === 0 ? 'ok' : 'FAILED'}  ${runtime}: ${checks} checks`);
  for (const problem of problems.slice(0, 20)) console.log(`        ${problem}`);
  return problems.length === 0;
}
