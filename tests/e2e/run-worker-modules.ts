import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

const RUNTIME = new URL('../fakes/workers-runtime.ts', import.meta.url).href;

function writeModule(url: string) {
  const path = fileURLToPath(url);

  if (/\.(sql|tsv)$/.test(path)) {
    return `export default ${JSON.stringify(readFileSync(path, 'utf8'))}`;
  }

  if (path.endsWith('.wasm')) {
    return [
      "import { readFileSync } from 'node:fs';",
      `export default new WebAssembly.Module(readFileSync(${JSON.stringify(path)}));`,
    ].join('\n');
  }
}

registerHooks({
  resolve: (name, context, next) =>
    name === 'cloudflare:workers' ? { url: RUNTIME, shortCircuit: true } : next(name, context),

  load(url, context, next) {
    const source = url.startsWith('file:') ? writeModule(url) : undefined;
    return source ? { format: 'module', source, shortCircuit: true } : next(url, context);
  },
});
