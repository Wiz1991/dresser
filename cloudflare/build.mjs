import { copyFileSync, existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { fileURLToPath } from 'node:url';
import { basename, dirname, join } from 'node:path';
import { getSecurityHeaders, HTTPS_ONLY } from '../server/http/security-headers.ts';
const here = dirname(fileURLToPath(import.meta.url));
const { version } = JSON.parse(readFileSync(join(here, '../package.json'), 'utf8'));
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
const doneByHands = {
  'storage/prepare-picture.ts': ['preparePicture'],
  'features/capture/codes.ts': ['readCodes'],
  'features/capture/colour.ts': ['measureGarmentColour'],
  'features/pictures/tile-picture.ts': ['makeTile'],
  'features/pictures/lone-garment.ts': ['makeLoneGarment'],
  'features/pictures/cloth-colour.ts': ['matchClothColour'],
  'features/pictures/soft-shadow.ts': ['addSoftShadow'],
  'features/pictures/plain-ground.ts': ['cutFromPlainBackground'],
};
function askInstead(file) {
  const names = doneByHands[file];
  for (const name of names) if (!readFileSync(join(here, '../server', file), 'utf8').includes(`export async function ${name}(`)) throw new Error(`${name} is gone from ${file}`);
  return [
    `export * from ${JSON.stringify(join(here, '../server', file))};`,
    `import { askHand } from ${JSON.stringify(join(here, 'hands/ask-hand.ts'))};`,
    ...names.map(name => `export const ${name} = (...args) => askHand('${name}', args);`),
  ].join('\n');
}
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
async function bundle(entry, folder) {
mkdirSync(folder, { recursive: true });
const result = await build({
  entryPoints: [join(here, entry)], outfile: join(folder, 'worker.js'), bundle: true, format: 'esm', platform: 'node', target: 'es2024',
  external: ['cloudflare:*', 'node:*'], conditions: ['workerd', 'worker', 'node', 'import'], mainFields: ['module', 'main'],
  minify: !process.env.PLAIN, keepNames: true, metafile: true, logLevel: 'warning',
  define: { 'import.meta.dirname': '"/app/server"', 'import.meta.filename': '"/app/server/x.ts"', 'import.meta.url': '"file:///app/server/x.ts"' },
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr('/'); const __dirname='/app'; const __filename='/app/x.js'; __cr('/')('node:util').debuglog = () => Object.assign(() => {}, { enabled: false });" },
  plugins: [{ name: 'komoda', setup(b) {
    b.onResolve({ filter: /.*/ }, a => swap[a.path] && !a.importer.includes('stand-ins') ? { path: swap[a.path] } : undefined);
    b.onResolve({ filter: /\.wasm$/ }, a => {
      const file = createRequire(a.importer.startsWith(here) ? import.meta.url : a.importer).resolve(a.path);
      copyFileSync(file, join(folder, basename(file)));
      return { path: `./${basename(file)}`, external: true };
    });
    b.onResolve({ filter: /^(unpdf|@cantoo\/pdf-lib)$/ }, () => entry === 'worker.ts' ? { path: at('nothing.ts') } : undefined);
    b.onResolve({ filter: /^\.\/work\.ts$/ }, a => entry === 'worker.ts' && a.importer.endsWith('/hands/ask-hand.ts') ? { path: at('no-work.ts') } : undefined);
    b.onResolve({ filter: /^\.\/model\.ts$/ }, a => a.importer.includes('/capture/cutout/') ? { path: at('cutout-model.ts') } : undefined);
    b.onResolve({ filter: /\/barcode-engine\.ts$/ }, () => ({ path: at('barcode-engine.ts') }));
    b.onResolve({ filter: /s3-settings\.ts$/ }, () => ({ path: join(here, 'r2-files.ts') }));
    b.onResolve({ filter: /^\.\/deliver\.ts$/ }, () => ({ path: join(here, 'mail.ts') }));
    b.onLoad({ filter: /find-my-way\/lib\/(handler-storage|node)\.js$/ }, a => ({ contents: withoutEval(a.path), loader: 'js' }));
    b.onResolve({ filter: /^\.{1,2}\/.*\.ts$/ }, a => {
      const file = join(a.resolveDir, a.path).split(join(here, '../server/'))[1];
      return doneByHands[file] && a.namespace === 'file' && !a.importer.endsWith('/hands/work.ts') ? { path: file, namespace: 'hands' } : undefined;
    });
    b.onLoad({ filter: /.*/, namespace: 'hands' }, a => ({ contents: askInstead(a.path), loader: 'js', resolveDir: here }));
    b.onLoad({ filter: /\/server\/version\.ts$/ }, () => ({ contents: `export const readVersion = () => ${JSON.stringify(version)};`, loader: 'js' }));
    b.onResolve({ filter: /^komoda:migrations$/ }, () => ({ path: 'm', namespace: 'm' }));
    b.onLoad({ filter: /.*/, namespace: 'm' }, () => ({ contents: 'export default ' + JSON.stringify(migrations), loader: 'js' }));
  } }],
});
const { inputs, bytes } = Object.values(result.metafile.outputs)[0];
const by = {};
for (const [f, { bytesInOutput }] of Object.entries(inputs)) { const k = /node_modules\/((@[^/]+\/)?[^/]+)/.exec(f)?.[1] ?? f.split('/')[0]; by[k] = (by[k] ?? 0) + bytesInOutput; }
console.log(Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => `${k} ${(v / 1e3).toFixed(0)}k`).join('\n'));
console.log(`${entry} ${(bytes / 1e6).toFixed(1)} MB\n`);
}
const toLines = headers => Object.entries(headers).map(([name, value]) => `  ${name}: ${value}`);
const screens = ['/*', ...toLines({ ...getSecurityHeaders({ hasBotCheck: true }), ...HTTPS_ONLY })];
const hashed = ['/assets/*', ...toLines({ 'cache-control': 'public, max-age=31536000, immutable' })];
writeFileSync(join(here, '../dist/_headers'), [...screens, ...hashed, ''].join('\n'));
for (const folder of ['hands', 'voice', 'watch']) {
  const modules = join(here, folder, 'node_modules');
  if (!existsSync(modules)) symlinkSync('../node_modules', modules);
}
await Promise.all([
  bundle('worker.ts', join(here, 'out')),
  bundle('hands/worker.ts', join(here, 'hands/out')),
]);
