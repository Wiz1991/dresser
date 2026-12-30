import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

interface StoredFile {
  key: string;
  bytes: number;
  sum?: string;
}

const DAY = 86_400_000;
const KEEP_DATABASES = 14;
const KEEP_DELETED_FOR = 30 * DAY;
const MOST_GONE_AT_ONCE = 0.5;

const { COPY_FROM, COPY_KEY, COPY_TO = '/copy' } = process.env;
const FILES = join(COPY_TO, 'files');
const DATABASES = join(COPY_TO, 'databases');
const GONE = join(COPY_TO, 'gone.json');

async function ask(path: string) {
  const answer = await fetch(`${COPY_FROM}/_move/${path}`, {
    headers: { 'x-move-key': COPY_KEY! },
    signal: AbortSignal.timeout(120_000),
  });

  if (!answer.ok) {
    throw new Error(`${path}: ${answer.status}`);
  }

  return Buffer.from(await answer.arrayBuffer());
}

async function listCopied() {
  const names = await readdir(FILES, { recursive: true, withFileTypes: true });

  return names
    .filter(name => name.isFile() && !name.name.endsWith('.part'))
    .map(name => join(name.parentPath, name.name).slice(FILES.length + 1));
}

async function save(path: string, data: Buffer) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(`${path}.part`, data);
  await rename(`${path}.part`, path);
}

async function listMissing(there: StoredFile[], copied: Set<string>) {
  const missing: StoredFile[] = [];

  for (const file of there) {
    const isHere = copied.has(file.key) && (await stat(join(FILES, file.key))).size === file.bytes;

    if (!isHere) {
      missing.push(file);
    }
  }

  return missing;
}

async function copyFile({ key, sum }: StoredFile) {
  const data = await ask(`file?key=${encodeURIComponent(key)}`);

  if (sum && createHash('md5').update(data).digest('hex') !== sum) {
    throw new Error(`${key} arrived damaged`);
  }

  await save(join(FILES, key), data);
}

async function copyDatabase() {
  const today = new Date().toISOString().slice(0, 10);
  const path = join(DATABASES, `${today}.db`);
  const fresh = join(DATABASES, 'fresh.db');
  await save(fresh, await ask('database'));

  const database = new DatabaseSync(fresh, { readOnly: true });
  const { integrity_check: result } = database.prepare('pragma integrity_check').get() as any;
  const { people } = database.prepare('select count(*) as people from users').get() as any;
  database.close();

  if (result !== 'ok' || !people) {
    throw new Error(`The database is not whole: ${result}, ${people} people`);
  }

  await rename(fresh, path);
  const all = (await readdir(DATABASES)).filter(name => /^\d{4}-/.test(name)).sort();

  for (const name of all.slice(0, -KEEP_DATABASES)) {
    await rm(join(DATABASES, name));
  }
}

async function forgetDeleted(there: Set<string>, copied: string[]) {
  const known: Record<string, number> = JSON.parse(await readFile(GONE, 'utf8').catch(() => '{}'));
  const missing = copied.filter(key => !there.has(key));

  if (missing.length > copied.length * MOST_GONE_AT_ONCE) {
    throw new Error(`${missing.length} of ${copied.length} files are gone there. All stay here.`);
  }

  const gone = Object.fromEntries(missing.map(key => [key, known[key] ?? Date.now()]));

  for (const [key, since] of Object.entries(gone)) {
    if (Date.now() - since > KEEP_DELETED_FOR) {
      await rm(join(FILES, key));
      delete gone[key];
    }
  }

  await save(GONE, Buffer.from(JSON.stringify(gone)));
}

async function copyAll() {
  await mkdir(FILES, { recursive: true });
  await copyDatabase();

  const there: StoredFile[] = JSON.parse((await ask('files')).toString());
  const copied = await listCopied();
  const missing = await listMissing(there, new Set(copied));

  for (const file of missing) {
    await copyFile(file);
  }

  await forgetDeleted(new Set(there.map(({ key }) => key)), await listCopied());
  console.log(`copied: ${there.length} files there, ${missing.length} new`);
}

for (;;) {
  const isDone = await copyAll().then(
    () => true,
    error => console.error('copy failed:', error.message),
  );

  if (process.argv.includes('once')) {
    process.exit(isDone ? 0 : 1);
  }

  await new Promise(resolve => setTimeout(resolve, isDone ? DAY : DAY / 24));
}
