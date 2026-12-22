// Writes dist/types: declarations from tsc, once for ESM and once for
// CommonJS, because TypeScript picks the module kind by file extension.
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const tsc = join(dirname(createRequire(import.meta.url).resolve('typescript/package.json')), 'bin/tsc');
execFileSync(process.execPath, [tsc, '-p', 'tsconfig.build.json'], { stdio: 'inherit' });
for (const name of readdirSync('dist/types', { recursive: true })) {
  if (!name.endsWith('.d.ts')) continue;
  const path = join('dist/types', name);
  const text = readFileSync(path, 'utf8');
  const withExtension = (extension) => text.replace(/((?:from |import\()['"]\.[^'"]*)\.ts(['"])/g, `$1${extension}$2`);
  writeFileSync(path.replace(/\.ts$/, '.cts'), withExtension('.cjs'));
  writeFileSync(path, withExtension('.js'));
}
