// Finds the code blocks of the documentation, for the tests that run them.
//   node tools/docs-snippets.ts php <directory>   writes the PHP ones there
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export interface Snippet {
  file: string;
  line: number;
  language: string;
  code: string;
  /** From `<!-- snippet: name -->` above the block: the code it continues. */
  context: string | undefined;
}

export const root = fileURLToPath(new URL('..', import.meta.url));

const list = (directory: string): string[] =>
  readdirSync(join(root, directory), { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.md') && !entry.parentPath.includes('node_modules'))
    .map((entry) => join(entry.parentPath, entry.name).slice(root.length));

export function documents(): string[] {
  return [
    'README.md',
    'README.bn.md',
    'CONTRIBUTING.md',
    'corpus/REVIEWERS.md',
    'docs/index.md',
    'php/dompdf/README.md',
    ...list('docs/guide'),
    ...list('examples'),
    ...readdirSync(join(root, 'packages')).map((name) => `packages/${name}/README.md`),
  ];
}

export function snippets(): Snippet[] {
  const found: Snippet[] = [];
  for (const file of documents()) {
    const text = readFileSync(join(root, file), 'utf8');
    // The comment may have a blank line below it, which formatters like.
    for (const match of text.matchAll(
      /(?:<!-- snippet: ([\w-]+) -->\s*?\n\s*?\n?)?^( *)```(\w*)[^\n]*\n([\s\S]*?)^\2```$/gm,
    )) {
      const [, context, indent = '', language = '', code = ''] = match;
      const line = text.slice(0, match.index).split('\n').length;
      found.push({ file, line, language, code: code.replaceAll(new RegExp(`^${indent}`, 'gm'), ''), context });
    }
  }
  return found;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , language, directory] = process.argv;
  if (!language || !directory) throw new Error('usage: node tools/docs-snippets.ts <language> <directory>');
  mkdirSync(directory, { recursive: true });
  for (const { file, line, code, context } of snippets().filter((s) => s.language === language)) {
    const name = `${file.replace(/\W+/g, '-')}-${line}${context ? `.${context}` : ''}.${language}`;
    writeFileSync(join(directory, name), code);
  }
}
