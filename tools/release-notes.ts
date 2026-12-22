// Prints what is new in the current version, from the changelogs of all packages.
import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const { version } = JSON.parse(readFileSync(join(root, 'packages/core/package.json'), 'utf8')) as { version: string };

/** Entries by heading, such as "Minor Changes". One change in several packages is listed once. */
const changes = new Map<string, Set<string>>();
for (const file of globSync('packages/*/CHANGELOG.md', { cwd: root }).sort()) {
  const section = readFileSync(join(root, file), 'utf8')
    .split(/^## /m)
    .find((part) => part.split('\n', 1)[0]?.trim() === version);
  for (const part of section?.split(/^### /m).slice(1) ?? []) {
    const [heading = '', ...lines] = part.split('\n');
    const entries = changes.get(heading) ?? new Set();
    changes.set(heading, entries);
    for (const entry of lines.join('\n').split(/^- /m).slice(1)) {
      // Not the lines about packages that only got the new number.
      if (!/^(Updated dependencies|@jukto\/\S+@)/.test(entry)) entries.add(entry.trim());
    }
  }
}
const parts = [...changes]
  .filter(([, entries]) => entries.size > 0)
  .map(([heading, entries]) => `### ${heading}\n\n${[...entries].map((entry) => `- ${entry}`).join('\n')}`);
if (parts.length === 0) throw new Error(`No changelog has entries for ${version}`);
console.log(parts.join('\n\n'));
