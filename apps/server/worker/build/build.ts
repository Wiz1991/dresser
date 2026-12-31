import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'esbuild';
import { writeHeaders } from './headers.ts';
import { ROOT, SERVER, WORKER } from './places.ts';
import { komoda } from './plugin.ts';

const WORKERS: Record<string, { entry: string; out: string }> = {
  server: { entry: join(WORKER, 'worker.ts'), out: join(SERVER, 'out') },
  'image-processor': {
    entry: join(ROOT, 'apps/image-processor/worker.ts'),
    out: join(ROOT, 'apps/image-processor/out'),
  },
};

const BANNER = [
  "import { createRequire as __cr } from 'node:module';",
  "const require = __cr('/');",
  "const __dirname = '/app';",
  "const __filename = '/app/x.js';",
  "__cr('/')('node:util').debuglog = () => Object.assign(() => {}, { enabled: false });",
].join(' ');

async function bundle(worker: string) {
  const { entry, out } = WORKERS[worker];
  mkdirSync(out, { recursive: true });

  const { metafile } = await build({
    entryPoints: [entry],
    outfile: join(out, 'worker.js'),
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'es2024',
    external: ['cloudflare:*', 'node:*'],
    conditions: ['workerd', 'worker', 'node', 'import'],
    mainFields: ['module', 'main'],
    minify: !process.env.PLAIN,
    keepNames: true,
    sourcemap: 'linked',
    metafile: true,
    logLevel: 'warning',
    define: {
      'import.meta.dirname': '"/app/server"',
      'import.meta.filename': '"/app/server/x.ts"',
      'import.meta.url': '"file:///app/server/x.ts"',
    },
    banner: { js: BANNER },
    plugins: [komoda({ out, isServer: worker === 'server' })],
  });

  const { bytes } = Object.values(metafile.outputs).find(({ entryPoint }) => entryPoint)!;
  console.log(`${worker}: ${(bytes / 1e6).toFixed(1)} MB`);
}

const [asked] = process.argv.slice(2);

if (asked && !WORKERS[asked]) {
  throw new Error(`There is no "${asked}" to build. Choose ${Object.keys(WORKERS).join(' or ')}.`);
}

const chosen = asked ? [asked] : Object.keys(WORKERS);

if (chosen.includes('server')) {
  writeHeaders();
}

await Promise.all(chosen.map(bundle));
