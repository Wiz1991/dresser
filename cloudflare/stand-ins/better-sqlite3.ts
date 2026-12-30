import { readFileSync, writeFileSync } from 'node:fs';
import type { Database as Memory } from 'sql.js';
import { makeDatabaseFile, openDatabaseFile } from '../app/storage/database-file.ts';
import { countStoredBytes } from '../app/storage/files-in-database.ts';
import { getStorage } from '../app/storage/storage.ts';

type Row = Record<string, unknown>;

const PAGE = 4096;
const MANY_ROWS = 50_000;
const countPages = () =>
  Math.max(1, Math.ceil((getStorage().sql.databaseSize - countStoredBytes()) / PAGE));

const toSql = (value: unknown) =>
  ArrayBuffer.isView(value)
    ? value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength)
    : value;

const fromSql = (value: unknown) => (value instanceof ArrayBuffer ? Buffer.from(value) : value);

class Statement {
  text: string;
  isRaw = false;
  isPlucked = false;

  constructor(text: string) {
    this.text = text;
  }

  raw() {
    this.isRaw = true;
    return this;
  }

  pluck() {
    this.isPlucked = true;
    return this;
  }

  #read(values: unknown[]) {
    const cursor = getStorage().sql.exec(this.text, ...values.flat().map(toSql));

    if (this.isRaw || this.isPlucked) {
      const rows = [...cursor.raw()].map(row => row.map(fromSql));

      count(cursor, this.text);

      return this.isPlucked ? rows.map(row => row[0]) : rows;
    }

    const rows = cursor.toArray() as Row[];
    count(cursor, this.text);

    for (const row of rows) {
      for (const name in row) {
        row[name] = fromSql(row[name]);
      }
    }

    return rows;
  }

  all(...values: unknown[]) {
    return this.#read(values);
  }

  get(...values: unknown[]) {
    return this.#read(values)[0];
  }

  run(...values: unknown[]) {
    const { sql } = getStorage();
    const cursor = sql.exec(this.text, ...values.flat().map(toSql));
    cursor.toArray();
    count(cursor, this.text);
    const [row] = sql.exec('select changes() c, last_insert_rowid() r').toArray();
    return { changes: Number(row.c), lastInsertRowid: Number(row.r) };
  }
}

export const used = { read: 0, written: 0 };

function count(cursor: SqlStorageCursor<any>, text: string) {
  used.read += cursor.rowsRead;
  used.written += cursor.rowsWritten;

  if (cursor.rowsRead > MANY_ROWS) {
    const query = text.slice(0, 300);
    console.warn({ message: 'a query read many rows', rows: cursor.rowsRead, query });
  }
}

const readAll = (file: Memory, text: string) => {
  const statement = file.prepare(text);
  const rows = [];

  while (statement.step()) {
    rows.push(statement.getAsObject());
  }

  statement.free();

  return rows;
};

export default class Database {
  inTransaction = false;
  copy?: Memory;

  constructor(path?: string, options?: { readonly?: boolean }) {
    if (path && options?.readonly) {
      this.copy = openDatabaseFile(readFileSync(path));
    }
  }

  prepare(text: string) {
    const { copy } = this;

    if (copy) {
      return { all: () => readAll(copy, text) };
    }

    if (text === 'vacuum into ?') {
      return { run: (path: string) => writeFileSync(path, makeDatabaseFile()) };
    }

    return new Statement(text);
  }

  exec(text: string) {
    getStorage().sql.exec(text);
    return this;
  }

  pragma(text: string, options?: { simple?: boolean }) {
    const table = /^table_info\((\w+)\)$/.exec(text)?.[1];

    if (table) {
      return this.prepare(`select * from pragma_table_info('${table}')`).all!();
    }

    if (/^page_(count|size)$/.test(text)) {
      const value = text === 'page_size' ? PAGE : countPages();
      return options?.simple ? value : [{ [text]: value }];
    }

    return [];
  }

  transaction<T>(work: (...args: any[]) => T) {
    const run = (...args: unknown[]) => {
      const wasInside = this.inTransaction;

      try {
        return getStorage().transactionSync(() => {
          this.inTransaction = true;
          return work(...args);
        });
      } finally {
        this.inTransaction = wasInside;
      }
    };

    return Object.assign(run, { deferred: run, immediate: run, exclusive: run });
  }

  close() {
    this.copy?.close();
  }
}
