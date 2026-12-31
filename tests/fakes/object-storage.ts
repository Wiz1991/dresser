import { DatabaseSync, type SQLInputValue, type StatementSync } from 'node:sqlite';

type Row = Record<string, any>;

const RETURNS_ROWS = /^\s*(select|with|insert|update|delete)\b/i;

type Prepare = (text: string) => StatementSync;

function rememberStatements(database: DatabaseSync): Prepare {
  const prepared = new Map<string, StatementSync>();

  return text => {
    const known = prepared.get(text) ?? database.prepare(text);
    known.setReturnArrays(true);
    prepared.set(text, known);
    return known;
  };
}

function readRows(database: DatabaseSync, prepare: Prepare, text: string, values: SQLInputValue[]) {
  if (!values.length && !RETURNS_ROWS.test(text)) {
    database.exec(text);
    return { names: [], rows: [] };
  }

  const statement = prepare(text);
  const rows = statement.all(...values) as unknown as any[][];
  return { names: statement.columns().map(({ name }) => name), rows };
}

function makeCursor(names: string[], rows: any[][]) {
  const toRow = (row: any[]): Row => Object.fromEntries(names.map((name, at) => [name, row[at]]));
  const left = rows.values();

  function* eachRow() {
    for (const row of left) {
      yield toRow(row);
    }
  }

  return {
    columnNames: names,
    rowsRead: rows.length,
    rowsWritten: 0,
    next: () => {
      const { done, value } = left.next();
      return done ? { done, value: undefined } : { done: false, value: toRow(value) };
    },
    toArray: () => [...eachRow()],
    raw: () => left,
    one: () => {
      if (rows.length !== 1) {
        throw new Error(`Expected exactly one result from SQL query, but got ${rows.length}`);
      }

      return toRow(rows[0]);
    },
    [Symbol.iterator]: eachRow,
  };
}

export type FakeObjectStorage = DurableObjectStorage & { database: DatabaseSync };

export function makeObjectStorage(path = ':memory:'): FakeObjectStorage {
  const database = new DatabaseSync(path);
  const prepare = rememberStatements(database);
  let depth = 0;

  const exec = (text: string, ...values: SQLInputValue[]) => {
    const { names, rows } = readRows(database, prepare, text, values);
    return makeCursor(names, rows);
  };

  const transactionSync = <T>(work: () => T): T => {
    const name = `step_${depth++}`;
    database.exec(depth === 1 ? 'begin' : `savepoint ${name}`);

    try {
      const result = work();
      database.exec(depth === 1 ? 'commit' : `release ${name}`);
      return result;
    } catch (error) {
      if (database.isTransaction) {
        database.exec(depth === 1 ? 'rollback' : `rollback to ${name}; release ${name}`);
      }

      throw error;
    } finally {
      depth--;
    }
  };

  return { database, transactionSync, sql: { exec } } as unknown as FakeObjectStorage;
}
