import { copyFileSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, join } from 'node:path';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import type { Plugin } from 'esbuild';
import { ROOT, SERVER, WORKER } from './places.ts';
import { DONE_BY_IMAGE_PROCESSORS, FILES, ONLY_IN_IMAGE_PROCESSOR, PACKAGES } from './swaps.ts';
import { withoutEval } from './without-eval.ts';

const { version } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));

const migrations = readMigrationFiles({ migrationsFolder: join(SERVER, 'migrations') }).map(
  ({ folderMillis, hash, sql }) => ({ at: folderMillis, hash, statements: sql }),
);

function askProcessorInstead(file: string) {
  const path = join(SERVER, file);
  const text = readFileSync(path, 'utf8');
  const names = DONE_BY_IMAGE_PROCESSORS[file];

  for (const name of names) {
    if (!text.includes(`export async function ${name}(`)) {
      throw new Error(`${name} is gone from ${file}`);
    }
  }

  return [
    `export * from ${JSON.stringify(path)};`,
    `import { processImage } from ${JSON.stringify(join(WORKER, 'bindings/image-processors.ts'))};`,
    ...names.map(name => `export const ${name} = (...args) => processImage('${name}', args);`),
  ].join('\n');
}

export const komoda = ({ out, isServer }: { out: string; isServer: boolean }): Plugin => ({
  name: 'komoda',
  setup(build) {
    build.onResolve({ filter: /.*/ }, ({ path, importer }) =>
      PACKAGES[path] && !importer.includes('stand-ins') ? { path: PACKAGES[path] } : undefined,
    );

    build.onResolve({ filter: /\.wasm$/ }, ({ path, importer }) => {
      const file = createRequire(importer).resolve(path);
      copyFileSync(file, join(out, basename(file)));

      return { path: `./${basename(file)}`, external: true };
    });

    for (const { filter, path, isMeant } of [
      ...(isServer ? ONLY_IN_IMAGE_PROCESSOR : []),
      ...FILES,
    ]) {
      build.onResolve({ filter }, ({ importer }) =>
        !isMeant || isMeant(importer) ? { path } : undefined,
      );
    }

    build.onLoad({ filter: /find-my-way\/lib\/(handler-storage|node)\.js$/ }, ({ path }) => ({
      contents: withoutEval(path),
      loader: 'js',
    }));

    build.onResolve(
      { filter: /^\.{1,2}\/.*\.ts$/ },
      ({ path, importer, namespace, resolveDir }) => {
        const file = join(resolveDir, path).split(`${SERVER}/`)[1];
        const isHandedOver = DONE_BY_IMAGE_PROCESSORS[file] && namespace === 'file';

        return isHandedOver && !importer.endsWith('/bindings/work.ts')
          ? { path: file, namespace: 'image-processor' }
          : undefined;
      },
    );

    build.onLoad({ filter: /.*/, namespace: 'image-processor' }, ({ path }) => ({
      contents: askProcessorInstead(path),
      loader: 'js',
      resolveDir: WORKER,
    }));

    build.onLoad({ filter: /\/server\/version\.ts$/ }, () => ({
      contents: `export const readVersion = () => ${JSON.stringify(version)};`,
      loader: 'js',
    }));

    build.onResolve({ filter: /^komoda:migrations$/ }, ({ path }) => ({
      path,
      namespace: 'migrations',
    }));

    build.onLoad({ filter: /.*/, namespace: 'migrations' }, () => ({
      contents: `export default ${JSON.stringify(migrations)}`,
      loader: 'js',
    }));
  },
});
