import initSqlJs, { type Database as File, type SqlJsStatic } from 'sql.js';
import engine from 'sql.js/dist/sql-wasm.wasm';

const NOT_COPIED = /^(_cf_|sqlite_|__miniflare|komoda_file|town|station)/;

let sqlite: Promise<SqlJsStatic> | undefined;

const openSqlite = () =>
  (sqlite ??= initSqlJs({
    instantiateWasm(imports: WebAssembly.Imports, done: (made: WebAssembly.Instance) => void) {
      const made = new WebAssembly.Instance(engine, imports);
      done(made);
      return made.exports;
    },
  }));

const quote = (name: string) => `"${name.replaceAll('"', '""')}"`;

export async function makeDatabaseFile({ sql }: DurableObjectStorage): Promise<Buffer> {
  const { Database } = await openSqlite();
  const file = new Database();

  const parts = sql
    .exec<{ type: string; name: string; sql: string }>(
      'select type, name, sql from sqlite_master where sql is not null',
    )
    .toArray()
    .filter(({ name }) => !NOT_COPIED.test(name));

  const tables = parts.filter(({ type }) => type === 'table');
  file.exec('pragma foreign_keys = off; begin');

  for (const table of tables) {
    file.exec(table.sql);
    copyRows(sql, table.name, file);
  }

  for (const part of parts.filter(({ type }) => type !== 'table')) {
    file.exec(part.sql);
  }

  file.exec('commit');
  const bytes = file.export();
  file.close();
  return Buffer.from(bytes);
}

function copyRows(sql: SqlStorage, table: string, file: File) {
  const rows = sql.exec(`select * from ${quote(table)}`);
  const marks = rows.columnNames.map(() => '?').join(', ');
  const names = rows.columnNames.map(quote).join(', ');
  const insert = file.prepare(`insert into ${quote(table)} (${names}) values (${marks})`);

  for (const row of rows.raw()) {
    insert.run(row.map(value => (value instanceof ArrayBuffer ? new Uint8Array(value) : value)));
  }

  insert.free();
}

export async function readDatabaseFile(bytes: Uint8Array) {
  const { Database } = await openSqlite();
  const file = new Database(bytes);

  return {
    close: () => file.close(),

    select<Row>(query: string): Row[] {
      const statement = file.prepare(query);
      const rows: Row[] = [];

      while (statement.step()) {
        rows.push(statement.getAsObject() as Row);
      }

      statement.free();
      return rows;
    },
  };
}
