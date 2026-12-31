import { copyFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, join } from 'node:path';
import type { Plugin } from 'esbuild';
import { withoutEval } from './without-eval.ts';

export const forWorkers = (out: string): Plugin => ({
  name: 'for-workers',
  setup(build) {
    build.onResolve({ filter: /\.wasm$/ }, ({ path, importer }) => {
      const file = createRequire(importer).resolve(path);
      copyFileSync(file, join(out, basename(file)));

      return { path: `./${basename(file)}`, external: true };
    });

    build.onLoad({ filter: /find-my-way\/lib\/(handler-storage|node)\.js$/ }, ({ path }) => ({
      contents: withoutEval(path),
      loader: 'js',
    }));
  },
});
