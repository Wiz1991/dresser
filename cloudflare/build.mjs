import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { fileURLToPath } from 'node:url';
import { basename, dirname, join } from 'node:path';
const here = dirname(fileURLToPath(import.meta.url));
const at = name => join(here, 'stand-ins', name);
const migrations = readMigrationFiles({ migrationsFolder: join(here, '../server/migrations') }).map(m => ({ at: m.folderMillis, hash: m.hash, statements: m.sql }));
const swap = {
  'better-sqlite3': at('better-sqlite3.ts'),
  'drizzle-orm/better-sqlite3/migrator': at('migrator.ts'),
  'drizzle-orm/migrator': at('migrator.ts'),
  sharp: join(here, 'pictures/sharp.ts'),
  '@fastify/compress': at('compress.ts'),
  'onnxruntime-node': at('nothing.ts'),
  undici: at('undici.ts'),
  ...(process.env.TRY && { 'node:dns/promises': join(here, 'try/dns.ts') }),
  'node:child_process': at('child_process.ts'),
  'node:fs/promises': at('fs-promises.ts'),
};
function withoutEval(path) {
  const text = readFileSync(path, 'utf8');
  const params = "return new Function('NullObject', fnBody.join('\\n'))(NullObject)";
  const prefix = "return new Function('path', 'i', `'use strict'\\nreturn ${lines.join(' && ')}`)";
  const changed = text
    .replace(params, 'return (...values) => { const made = new NullObject(); params.forEach((name, i) => { made[name] = i < 4 ? values[i] : values[4][i - 4]; }); return made; }')
    .replace("new Function('derivedConstraints', lines.join('\\n'))", '() => this.handlers.at(-1)')
    .replace(prefix, 'return (path, i) => path.startsWith(prefix, i)');
  if (changed === text) throw new Error('find-my-way has changed: ' + path);
  return changed;
}
mkdirSync(join(here, 'out'), { recursive: true });
const result = await build({
  entryPoints: [join(here, 'worker.ts')], outfile: join(here, 'out/worker.js'), bundle: true, format: 'esm', platform: 'node', target: 'es2024',
  external: ['cloudflare:*', 'node:*'], conditions: ['workerd', 'worker', 'node', 'import'], mainFields: ['module', 'main'],
  minify: !process.env.PLAIN, keepNames: true, metafile: true, logLevel: 'warning',
  define: { 'import.meta.dirname': '"/app/server"', 'import.meta.filename': '"/app/server/x.ts"', 'import.meta.url': '"file:///app/server/x.ts"' },
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr('/'); const __dirname='/app'; const __filename='/app/x.js';" },
  plugins: [{ name: 'komoda', setup(b) {
    b.onResolve({ filter: /.*/ }, a => swap[a.path] && !a.importer.includes('stand-ins') ? { path: swap[a.path] } : undefined);
    b.onResolve({ filter: /\.wasm$/ }, a => {
      const file = createRequire(a.importer.startsWith(here) ? import.meta.url : a.importer).resolve(a.path);
      copyFileSync(file, join(here, 'out', basename(file)));
      return { path: `./${basename(file)}`, external: true };
    });
    b.onResolve({ filter: /^\.\/model\.ts$/ }, a => a.importer.includes('/capture/cutout/') ? { path: at('cutout-model.ts') } : undefined);
    b.onResolve({ filter: /\/barcode-engine\.ts$/ }, () => ({ path: at('barcode-engine.ts') }));
    b.onResolve({ filter: /s3-settings\.ts$/ }, () => ({ path: join(here, 'r2-files.ts') }));
    b.onLoad({ filter: /find-my-way\/lib\/(handler-storage|node)\.js$/ }, a => ({ contents: withoutEval(a.path), loader: 'js' }));
    b.onResolve({ filter: /^komoda:migrations$/ }, () => ({ path: 'm', namespace: 'm' }));
    b.onLoad({ filter: /.*/, namespace: 'm' }, () => ({ contents: 'export default ' + JSON.stringify(migrations), loader: 'js' }));
  } }],
});
const sizes = Object.values(result.metafile.outputs)[0].inputs;
const by = {};
for (const [f, { bytesInOutput }] of Object.entries(sizes)) { const k = /node_modules\/((@[^/]+\/)?[^/]+)/.exec(f)?.[1] ?? f.split('/')[0]; by[k] = (by[k] ?? 0) + bytesInOutput; }
console.log(Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, v]) => `${k} ${(v / 1e3).toFixed(0)}k`).join('\n'));
console.log('total', (Object.values(result.metafile.outputs)[0].bytes / 1e6).toFixed(1), 'MB');
