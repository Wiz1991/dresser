import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig, mergeConfig } from 'vitest/config';
import own from '../../vitest.config.ts';

const root = join(import.meta.dirname, '../..');

export default mergeConfig(
  own,
  defineConfig({
    root,
    plugins: [
      {
        name: 'pictures',
        enforce: 'pre',
        resolveId(id, importer) {
          const isOurs = id === 'sharp' && importer?.startsWith(join(root, 'server'));
          return isOurs ? join(root, 'cloudflare/pictures/sharp.ts') : undefined;
        },
        load(id) {
          if (id.endsWith('.wasm')) {
            const code = readFileSync(id).toString('base64');
            return `export default new WebAssembly.Module(Buffer.from('${code}', 'base64'));`;
          }
        },
      },
    ],
    test: {
      server: { deps: { inline: [/jsquash/, /\.wasm/] } },
      setupFiles: [join(root, 'cloudflare/tests/fake-images.ts')],
    },
  }),
);
