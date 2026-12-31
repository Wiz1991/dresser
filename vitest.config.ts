import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig, type Plugin } from 'vitest/config';

const workerFiles: Plugin = {
  name: 'worker-files',
  enforce: 'pre',
  load(id) {
    if (/\.(sql|tsv)$/.test(id)) {
      return `export default ${JSON.stringify(readFileSync(id, 'utf8'))}`;
    }

    if (id.endsWith('.wasm')) {
      return [
        "import { readFileSync } from 'node:fs';",
        `export default new WebAssembly.Module(readFileSync(${JSON.stringify(id)}));`,
      ].join('\n');
    }
  },
};

export default defineConfig({
  plugins: [workerFiles],
  resolve: {
    alias: {
      'cloudflare:workers': join(import.meta.dirname, 'tests/fakes/workers-runtime.ts'),
    },
  },
  test: {
    include: [
      'tests/unit/**/*.test.ts',
      'tests/integration/**/*.test.ts',
      'apps/web/src/**/__tests__/*.test.ts',
    ],
    setupFiles: ['tests/setup.ts'],
    server: { deps: { inline: [/\.wasm$/] } },
    testTimeout: 120000,
    hookTimeout: 60000,
  },
});
