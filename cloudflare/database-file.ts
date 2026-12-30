import initSqlJs, { type Database as Memory, type SqlJsStatic } from 'sql.js';
import engine from 'sql.js/dist/sql-wasm.wasm';
import { getStorage } from './storage.ts';

const OWN_TABLES = /^(_cf_|sqlite_|__miniflare|komoda_file)/;

let sqlite: SqlJsStatic;

export async function readyDatabaseFiles() {
  sqlite = await initSqlJs({
    instantiateWasm(imports: WebAssembly.Imports, done: (made: WebAssembly.Instance) => void) {
      const made = new WebAssembly.Instance(engine, imports);
      done(made);
      return made.exports;
    },
  } as object);
}

export const openDatabaseFile = (bytes: Uint8Array) => new sqlite.Database(bytes);

const quote = (name: string) => `"${name.replaceAll('"', '""')}"`;

export function makeDatabaseFile(): Uint8Array {
  const { sql } = getStorage();
  const file = new sqlite.Database();

  const parts = sql
    .exec<{ type: string; name: string; sql: string }>(
      'select type, name, sql from sqlite_master where sql is not null',
    )
    .toArray()
    .filter(({ name }) => !OWN_TABLES.test(name));

  const tables = parts.filter(({ type }) => type === 'table');

  file.exec('pragma foreign_keys = off; begin');

  for (const table of tables) {
    file.exec(table.sql);
    copyRows(table.name, file);
  }

  for (const part of parts.filter(({ type }) => type !== 'table')) {
    file.exec(part.sql);
  }

  file.exec('commit');

  const bytes = file.export();
  file.close();

  return bytes;
}

function copyRows(table: string, file: Memory) {
  const rows = getStorage().sql.exec(`select * from ${quote(table)}`);
  const marks = rows.columnNames.map(() => '?').join(', ');
  const names = rows.columnNames.map(quote).join(', ');
  const insert = file.prepare(`insert into ${quote(table)} (${names}) values (${marks})`);

  for (const row of rows.raw()) {
    insert.run(row.map(value => (value instanceof ArrayBuffer ? new Uint8Array(value) : value)));
  }

  insert.free();
}

export function bringIn(bytes: Uint8Array): Record<string, number> {
  const file = openDatabaseFile(bytes);
  const storage = getStorage();

  const names = storage.sql
    .exec<{ name: string }>("select name from sqlite_master where type = 'table'")
    .toArray()
    .map(({ name }) => name)
    .filter(name => !OWN_TABLES.test(name));

  const counts: Record<string, number> = {};

  storage.transactionSync(() => {
    storage.sql.exec('pragma defer_foreign_keys = on');

    for (const name of names) {
      storage.sql.exec(`delete from ${quote(name)}`);
    }

    for (const name of names) {
      const rows = file.prepare(`select * from ${quote(name)}`);
      const columns = rows.getColumnNames();
      const marks = columns.map(() => '?').join(', ');
      const into = `insert into ${quote(name)} (${columns.map(quote).join(', ')}) values (${marks})`;
      counts[name] = 0;

      while (rows.step()) {
        storage.sql.exec(into, ...rows.get());
        counts[name]++;
      }

      rows.free();
    }
  });

  file.close();

  return counts;
}
