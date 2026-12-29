import { mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import Database from 'better-sqlite3';
import { type BetterSQLite3Database, drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { getDataDir, MIGRATIONS_DIR } from '../paths.ts';
import * as schema from './schema/index.ts';

export const DATA = getDataDir();
export type Db = BetterSQLite3Database<typeof schema> & { $client: Database.Database };

const settle = (d: Database.Database) => {
  d.pragma('journal_mode = WAL');
  d.pragma('foreign_keys = ON');
  d.pragma('busy_timeout = 4000');
  return d;
};

const BEFORE_UPDATE = 'before-update-';
const UPDATES_KEPT = 3;

function copyBeforeUpdate(database: Database.Database, folder: string) {
  const isNew = !database
    .prepare("select 1 from sqlite_master where name = '__drizzle_migrations'")
    .get();
  if (isNew) {
    return;
  }

  const last = database.prepare('select max(created_at) from __drizzle_migrations').pluck().get() as
    | number
    | null;
  const newest = readMigrationFiles({ migrationsFolder: MIGRATIONS_DIR }).at(-1)?.folderMillis ?? 0;
  if (last === null || newest <= last) {
    return;
  }

  mkdirSync(folder, { recursive: true });

  for (const left of readdirSync(folder).filter(file => /^before-update-.+\.part/.test(file))) {
    rmSync(join(folder, left));
  }

  const name = `${BEFORE_UPDATE}${new Date().toISOString().replace(/\W/g, '-')}`;
  const unfinished = join(folder, `${name}.part`);

  try {
    database.prepare('vacuum into ?').run(unfinished);
    renameSync(unfinished, join(folder, `${name}.db`));
  } finally {
    rmSync(unfinished, { force: true });
  }

  const copies = readdirSync(folder).filter(file => /^before-update-.+\.db$/.test(file));

  for (const old of copies.sort().reverse().slice(UPDATES_KEPT)) {
    rmSync(join(folder, old));
  }
}

export function openDb(file = join(DATA, 'dresser.db')): Db {
  if (file !== ':memory:') {
    mkdirSync(dirname(file), { recursive: true });
  }

  const db = drizzle(settle(new Database(file)), { schema }) as Db;

  if (file !== ':memory:') {
    copyBeforeUpdate(db.$client, join(dirname(file), 'backups'));
  }

  db.$client.pragma('foreign_keys = OFF');
  migrate(db, { migrationsFolder: MIGRATIONS_DIR });
  db.$client.pragma('foreign_keys = ON');
  return db;
}
