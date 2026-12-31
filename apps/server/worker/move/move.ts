import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import Database from 'better-sqlite3';

interface StoredFile {
  key: string;
  sum?: string;
}

type Counts = Record<string, number>;

const [way, ...rest] = process.argv.slice(2);
const isGate = ['open', 'close', 'restore'].includes(way);
const [folder, address] = isGate ? ['', rest[0]] : rest;
const { MOVE_KEY = '', TRY_KEY = '' } = process.env;
const AT_ONCE = 6;
const SHORTCUT = 'Komoda.shortcut';

if ((!isGate && !['there', 'back'].includes(way)) || !address || !MOVE_KEY) {
  console.log('MOVE_KEY=… node move.ts there|back <data folder> <address>');
  console.log('MOVE_KEY=… node move.ts open|close <address>');
  console.log('MOVE_KEY=… node move.ts restore <address> <2026-12-30T18:00:00Z, or a point>');
  process.exit(1);
}

async function ask(path: string, method = 'GET', body?: BodyInit) {
  for (let attempt = 1; ; attempt++) {
    try {
      const answer = await fetch(`${address}/_move/${path}`, {
        method,
        body,
        headers: { 'x-move-key': MOVE_KEY, 'x-try-key': TRY_KEY },
      });

      if (!answer.ok) {
        throw new Error(`${path}: ${answer.status} ${(await answer.text()).slice(0, 200)}`);
      }

      return answer;
    } catch (error) {
      if (attempt === 4) {
        throw error;
      }

      await new Promise(resolve => setTimeout(resolve, attempt * 1000));
    }
  }
}

async function forEach<T>(all: T[], work: (one: T) => Promise<void>) {
  const left = [...all];

  const take = async () => {
    while (left.length) {
      await work(left.shift() as T);
    }
  };

  await Promise.all(Array.from({ length: AT_ONCE }, take));
}

const createSum = (data: Buffer) => createHash('md5').update(data).digest('hex');

function listHere(): StoredFile[] {
  return ['u', 'removed', 'deleted']
    .filter(name => existsSync(join(folder, name)))
    .flatMap(name =>
      readdirSync(join(folder, name), { recursive: true, encoding: 'utf8' }).map(
        path => `${name}/${path}`,
      ),
    )
    .filter(key => statSync(join(folder, key)).isFile())
    .map(key => ({ key, sum: createSum(readFileSync(join(folder, key))) }));
}

const listThere = async (): Promise<StoredFile[]> => (await ask('files')).json();

function countRows(database: Database.Database): Counts {
  const tables = database
    .prepare("select name from sqlite_master where type = 'table' and name not like 'sqlite_%'")
    .pluck()
    .all() as string[];

  return Object.fromEntries(
    tables.map(name => [
      name,
      Number(database.prepare(`select count(*) from "${name}"`).pluck().get()),
    ]),
  );
}

async function moveThere() {
  const here = listHere();
  const known = new Map((await listThere()).map(({ key, sum }) => [key, sum]));
  const missing = here.filter(({ key, sum }) => known.get(key) !== sum);
  let bytesSent = 0;

  await forEach(missing, async ({ key }) => {
    const data = readFileSync(join(folder, key));
    const { sum } = await (await ask(`file?key=${encodeURIComponent(key)}`, 'PUT', data)).json();
    bytesSent += data.length;

    if (sum !== createSum(data)) {
      throw new Error(`${key} arrived damaged`);
    }
  });

  console.log(
    `files: ${here.length} here, ${missing.length} sent, ${(bytesSent / 1e6).toFixed(1)} MB`,
  );

  const shortcut = join(folder, SHORTCUT);

  if (existsSync(shortcut)) {
    await ask(`file?key=${SHORTCUT}`, 'PUT', readFileSync(shortcut));
    console.log('the Shortcut for iPhones: sent');
  }

  const temporary = mkdtempSync(join(tmpdir(), 'komoda-move-'));

  try {
    const copy = join(temporary, 'copy.db');
    const live = new Database(join(folder, 'dresser.db'), { readonly: true });
    await live.backup(copy);
    live.close();
    const counts = await (await ask('database', 'PUT', readFileSync(copy))).json();
    check(countRows(new Database(copy, { readonly: true })), counts);
  } finally {
    rmSync(temporary, { recursive: true });
  }

  const arrived = new Map((await listThere()).map(({ key, sum }) => [key, sum]));
  const lost = here.filter(({ key, sum }) => arrived.get(key) !== sum);

  if (lost.length) {
    throw new Error(`${lost.length} files are missing there`);
  }

  console.log('Everything is there. Nothing was changed here.');
}

function check(expected: Counts, counts: Counts) {
  const wrong = Object.entries(expected).filter(([name, count]) => (counts[name] ?? 0) !== count);

  if (wrong.length) {
    throw new Error(`Rows differ: ${wrong.map(([name]) => name).join(', ')}`);
  }

  const rows = Object.values(expected).reduce((sum, count) => sum + count, 0);

  console.log(
    `database: ${rows} rows in ${Object.keys(expected).length} tables, the same on both sides`,
  );
}

async function moveBack() {
  mkdirSync(folder, { recursive: true });

  if (readdirSync(folder).length) {
    throw new Error(`${folder} is not empty`);
  }

  const there = await listThere();

  await forEach(there, async ({ key, sum }) => {
    const answer = await ask(`file?key=${encodeURIComponent(key)}`);
    const data = Buffer.from(await answer.arrayBuffer());

    if (sum && createSum(data) !== sum) {
      throw new Error(`${key} arrived damaged`);
    }

    mkdirSync(dirname(join(folder, key)), { recursive: true });
    writeFileSync(join(folder, key), data);
  });

  const file = join(folder, 'dresser.db');
  writeFileSync(file, Buffer.from(await (await ask('database')).arrayBuffer()));
  const database = new Database(file, { readonly: true });
  const result = database.pragma('integrity_check', { simple: true });
  console.log(`files: ${there.length}, database: ${result}`);
}

async function setOpen(isOpen: boolean) {
  await ask('open', isOpen ? 'PUT' : 'DELETE');

  for (let look = 0; look < 40; look++) {
    await new Promise(resolve => setTimeout(resolve, 500));
    const answer = await ask('open').catch(() => null);

    if (answer && (await answer.json()).isOpen === isOpen) {
      console.log(
        isOpen ? 'Open: alerts and mail run here now.' : 'Closed: nothing runs by itself here.',
      );

      return;
    }
  }

  throw new Error('It did not come back');
}

async function restore() {
  const to = rest[1];

  if (!to) {
    throw new Error('Say which time to go back to');
  }

  const { undo } = await (await ask(`restore?to=${encodeURIComponent(to)}`, 'POST')).json();
  console.log(`The database is back at ${to}. To undo that, restore ${undo}`);
}

const WAYS: Record<string, () => Promise<void>> = {
  restore,
  there: moveThere,
  back: moveBack,
  open: () => setOpen(true),
  close: () => setOpen(false),
};
await WAYS[way]();
