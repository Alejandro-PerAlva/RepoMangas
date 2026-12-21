import { registerHooks } from 'node:module';
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const sqliteShim = new URL('../src/__tests__/shims/expo-sqlite.ts', import.meta.url).href;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'expo-sqlite') return nextResolve(sqliteShim, context);
    if ((specifier.startsWith('./') || specifier.startsWith('../')) && !path.extname(specifier) && context.parentURL) {
      const base = path.resolve(path.dirname(fileURLToPath(context.parentURL)), specifier);
      if (existsSync(base + '.ts')) return nextResolve(pathToFileURL(base + '.ts').href, context);
      if (existsSync(path.join(base, 'index.ts'))) return nextResolve(pathToFileURL(path.join(base, 'index.ts')).href, context);
    }
    return nextResolve(specifier, context);
  },
});
