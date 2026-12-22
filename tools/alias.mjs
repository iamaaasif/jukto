// Lets tools import @jukto/* from source: node --import ./tools/alias.mjs <tool>
import { registerHooks } from 'node:module';

registerHooks({
  resolve(specifier, context, next) {
    const name = /^@jukto\/([\w-]+)$/.exec(specifier)?.[1];
    if (!name) return next(specifier, context);
    return { url: new URL(`../packages/${name}/src/index.ts`, import.meta.url).href, shortCircuit: true };
  },
});
