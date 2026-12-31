import { mkdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { build } from 'esbuild';
import { ROOT } from './places.ts';
import { komoda } from './plugin.ts';

interface Bundle {
  entry: string;
  out: string;
  isServer: boolean;
}

const BANNER = [
  "import { createRequire as __cr } from 'node:module';",
  "const require = __cr('/');",
  "const __dirname = '/app';",
  "const __filename = '/app/x.js';",
  "__cr('/')('node:util').debuglog = () => Object.assign(() => {}, { enabled: false });",
].join(' ');

export async function bundle({ entry, out, isServer }: Bundle) {
  mkdirSync(out, { recursive: true });

  const { metafile } = await build({
    entryPoints: [entry],
    outfile: join(out, 'worker.js'),
    bundle: true,
    format: 'esm',
    platform: 'node',
    loader: { '.sql': 'text', '.tsv': 'text' },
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
    plugins: [komoda({ out, isServer })],
  });

  const { bytes } = Object.values(metafile.outputs).find(({ entryPoint }) => entryPoint)!;
  console.log(`${relative(ROOT, out)}: ${(bytes / 1e6).toFixed(1)} MB`);
}
