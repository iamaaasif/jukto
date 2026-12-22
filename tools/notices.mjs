// Writes THIRD_PARTY_NOTICES.md for everything the published packages contain
// that others wrote. `--check` only reports whether the files are current.
import { existsSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (path) => readFileSync(path, 'utf8').trim();

/** A package that ends up inside dist/, found from the package that needs it. */
function bundled(name, from, what) {
  const directory = realpathSync(join(from, 'node_modules', name));
  const { version, license, homepage, repository } = JSON.parse(read(join(directory, 'package.json')));
  const file = readdirSync(directory).find((entry) => /^licen[cs]e/i.test(entry));
  if (!file) throw new Error(`${name} has no licence file`);
  const url = String(homepage ?? repository?.url ?? repository ?? '').replace(/^git\+|\.git$|#readme$/g, '');
  return { directory, title: `${name} ${version}`, license, url, what, text: read(join(directory, file)) };
}

const core = join(root, 'packages/core');
const harfbuzz = bundled('harfbuzzjs', core, 'The WebAssembly builds of HarfBuzz.');
const linebreak = bundled('linebreak', core, 'Where lines may break (UAX #14).');
const trie = bundled('unicode-trie', dirname(dirname(linebreak.directory)), 'Lookup tables of linebreak.');
const fflate = bundled('fflate', dirname(dirname(trie.directory)), 'Unpacks the lookup tables of linebreak.');
const unicode = {
  title: 'Unicode Character Database 17.0.0',
  license: 'Unicode-3.0',
  url: 'https://www.unicode.org/license.txt',
  what: 'Tables of scripts, bidirectional classes and brackets.',
  text: read(join(root, 'tools/ucd/LICENSE.txt')),
};
const CORE = [
  {
    title: 'HarfBuzz',
    license: 'MIT-Modern-Variant',
    url: 'https://github.com/harfbuzz/harfbuzz',
    what: 'The text shaping and font subsetting engine, inside the two .wasm files.',
    text: read(join(root, 'tools/licenses/HarfBuzz.txt')),
  },
  harfbuzz,
  bundled('bidi-js', core, 'The Unicode Bidirectional Algorithm.'),
  linebreak,
  trie,
  fflate,
  unicode,
];

const section = ({ title, license, url, what, text }) =>
  `## ${title}\n\n${what} Licence: ${license}. <${url}>\n\n\`\`\`text\n${text}\n\`\`\`\n`;
const page = (intro, parts) => `# Third-party notices\n\n${intro}\n\n${parts.map(section).join('\n')}`;

const FONTS = `## Test fonts

The fonts in \`fonts/\` are used by the tests, the examples and the playground.
They are not part of any published package. All are under the SIL Open Font
License 1.1; the licence files are in \`fonts/licenses/\`.
`;
const files = {
  'packages/core/THIRD_PARTY_NOTICES.md': page('`@jukto/core` contains the following work of others.', CORE),
  'php/dompdf/THIRD_PARTY_NOTICES.md': page('`jukto/dompdf` contains the following work of others.', [unicode]),
  'THIRD_PARTY_NOTICES.md': `${page('Jukto contains the following work of others.', CORE)}\n${FONTS}`,
};

// esbuild names the source of everything it bundles in a comment.
const bundle = join(core, 'dist/index.js');
if (existsSync(bundle)) {
  for (const [, name, version] of read(bundle).matchAll(
    /^\/\/ .*node_modules\/\.pnpm\/([^/]+)@([^/@]+)\/node_modules/gm,
  )) {
    if (CORE.some(({ title }) => title === `${name.replace('+', '/')} ${version}`)) continue;
    throw new Error(`${name} ${version} is in the bundle, but tools/notices.mjs does not know it`);
  }
}

const check = process.argv.includes('--check');
for (const [path, content] of Object.entries(files)) {
  if (!check) writeFileSync(join(root, path), content);
  else if (read(join(root, path)) !== content.trim()) {
    console.error(`${path} is out of date; run \`pnpm notices\``);
    process.exitCode = 1;
  }
}
