import { EventEmitter } from 'node:events';
import { and, desc, eq, getTableColumns, gte, inArray, sql } from 'drizzle-orm';
import type { SQLiteColumn } from 'drizzle-orm/sqlite-core';
import { AppError } from '../../../domain/app-error.ts';
import { isTracked, UNTRACKED_TYPES } from '../../../domain/clothes/kinds.ts';
import type { WearLog } from '../../../domain/types.ts';
import { getCurrentUserId } from '../../current-user.ts';
import type { Db } from '../db.ts';
import { type AnyTable, type Kind, type Kinds, TABLES, values, wearLog } from '../schema/index.ts';

const fromRow = (row: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(row).filter(([column, value]) => column !== 'userId' && value !== null),
  );

const toRow = (table: AnyTable, thing: object) => {
  const fields = thing as Record<string, unknown>;

  return Object.fromEntries(
    Object.keys(getTableColumns(table)).map(column => [
      column,
      column === 'userId' ? getCurrentUserId() : (fields[column] ?? null),
    ]),
  );
};

function isVisible(kind: Kind, thing: any) {
  switch (kind) {
    case 'item':
      return isTracked(thing);
    case 'draft':
    case 'deal':
      return isTracked(thing.item);
    default:
      return true;
  }
}

export interface Before {
  docs: [kind: Kind, id: string, was: string | null][];
  kv: [key: string, was: string | null][];
  log: [id: string, was: string | null][];
}

const toJson = (thing: object | undefined) => (thing ? JSON.stringify(thing) : null);

const isOwnRecord = (table: AnyTable, id: string) =>
  and(eq(table.userId, getCurrentUserId()), eq(table.id, id));

const USER_AND_ID = { userId: sql.placeholder('userId'), id: sql.placeholder('id') };

const encodeRow = (table: AnyTable, row: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries<SQLiteColumn>(getTableColumns(table)).map(([name, column]) => [
      name,
      row[name] === null ? null : column.mapToDriverValue(row[name]),
    ]),
  );

function prepareTable(db: Db, table: AnyTable) {
  const names = Object.keys(getTableColumns(table));
  const row = Object.fromEntries(names.map(name => [name, sql`${sql.placeholder(name)}`]));

  const newRow = Object.fromEntries(
    names.map(name => [name, sql`excluded.${sql.identifier(table[name].name)}`]),
  );

  return {
    find: db
      .select()
      .from(table)
      .where(and(eq(table.userId, USER_AND_ID.userId), eq(table.id, USER_AND_ID.id)))
      .prepare(),
    save: db
      .insert(table)
      .values(row)
      .onConflictDoUpdate({ target: [table.userId, table.id], set: newRow })
      .prepare(),
  };
}

const prepareValues = (db: Db) =>
  db
    .select({ value: values.value })
    .from(values)
    .where(
      and(eq(values.userId, sql.placeholder('userId')), eq(values.key, sql.placeholder('key'))),
    )
    .prepare();

export class Records extends EventEmitter {
  db: Db;
  protected before: Before | null = null;
  protected touched = false;
  #remembered = new Set<string>();
  #tables = new Map<Kind, ReturnType<typeof prepareTable>>();
  #values: ReturnType<typeof prepareValues>;

  constructor(db: Db) {
    super();
    this.db = db;
    this.#values = prepareValues(db);
    this.setMaxListeners(200);
  }

  protected rememberFromHere() {
    this.before = { docs: [], kv: [], log: [] };
    this.#remembered.clear();
  }

  #prepared(kind: Kind) {
    let prepared = this.#tables.get(kind);

    if (!prepared) {
      prepared = prepareTable(this.db, TABLES[kind] as AnyTable);
      this.#tables.set(kind, prepared);
    }

    return prepared;
  }

  getAll<K extends Kind>(kind: K): Kinds[K][] {
    const table = TABLES[kind] as AnyTable;

    return this.db
      .select()
      .from(table)
      .where(eq(table.userId, getCurrentUserId()))
      .orderBy(table.id)
      .all()
      .map(row => fromRow(row) as unknown as Kinds[K])
      .filter(thing => isVisible(kind, thing));
  }

  get<K extends Kind>(kind: K, id: string): Kinds[K] | undefined {
    const thing = this.#stored(kind, id);
    return thing && isVisible(kind, thing) ? thing : undefined;
  }

  getOrFail<K extends Kind>(kind: K, id: string): Kinds[K] {
    const thing = this.get(kind, id);
    if (!thing) {
      throw new AppError(404, 'not_found', 'That is not here any more.');
    }

    return thing;
  }

  #stored<K extends Kind>(kind: K, id: string): Kinds[K] | undefined {
    const row = this.#prepared(kind).find.get({ userId: getCurrentUserId(), id });
    return row && (fromRow(row) as unknown as Kinds[K]);
  }

  getUntrackedItems(): { id: string; sample: boolean }[] {
    const { item: items } = TABLES;

    return this.db
      .select({ id: items.id, sample: items.sample })
      .from(items)
      .where(and(eq(items.userId, getCurrentUserId()), inArray(items.type as any, UNTRACKED_TYPES)))
      .all()
      .map(item => ({ id: item.id, sample: !!item.sample }));
  }

  save<K extends Kind>(kind: K, thing: Kinds[K]) {
    const table = TABLES[kind] as AnyTable;
    this.#rememberThing(kind, thing.id);
    this.#prepared(kind).save.run(encodeRow(table, toRow(table, thing)));
    this.touched = true;
    return thing;
  }

  delete(kind: Kind, id: string) {
    const table = TABLES[kind] as AnyTable;
    this.#rememberThing(kind, id);
    this.db.delete(table).where(isOwnRecord(table, id)).run();
    this.touched = true;
  }

  #rememberThing(kind: Kind, id: string) {
    const name = `${kind}:${id}`;

    if (this.before && !this.#remembered.has(name)) {
      this.#remembered.add(name);
      this.before.docs.push([kind, id, toJson(this.#stored(kind, id))]);
    }
  }

  getValue<T>(key: string): T | null {
    const json = this.#storedValue(key);
    return json === null ? null : JSON.parse(json);
  }

  setValue(key: string, value: unknown) {
    if (this.before && !this.before.kv.some(([other]) => other === key)) {
      this.before.kv.push([key, this.#storedValue(key)]);
    }

    const userId = getCurrentUserId();
    this.touched = true;

    if (value === null || value === undefined) {
      this.db
        .delete(values)
        .where(and(eq(values.userId, userId), eq(values.key, key)))
        .run();

      return;
    }

    const json = JSON.stringify(value);

    this.db
      .insert(values)
      .values({ userId, key, value: json })
      .onConflictDoUpdate({ target: [values.userId, values.key], set: { value: json } })
      .run();
  }

  #storedValue(key: string): string | null {
    return this.#values.get({ userId: getCurrentUserId(), key })?.value ?? null;
  }

  getWearLog(since: number): WearLog[] {
    return this.db
      .select()
      .from(wearLog)
      .where(and(eq(wearLog.userId, getCurrentUserId()), gte(wearLog.at, since)))
      .orderBy(desc(wearLog.at))
      .all()
      .map(row => fromRow(row) as unknown as WearLog);
  }

  addLog(worn: WearLog) {
    if (this.before && !this.before.log.some(([other]) => other === worn.id)) {
      this.before.log.push([worn.id, toJson(this.#storedLog(worn.id))]);
    }

    const row = toRow(wearLog, worn) as typeof wearLog.$inferInsert;

    this.db
      .insert(wearLog)
      .values(row)
      .onConflictDoUpdate({ target: [wearLog.userId, wearLog.id], set: row })
      .run();

    this.touched = true;
  }

  protected deleteLog(id: string) {
    this.db.delete(wearLog).where(isOwnRecord(wearLog, id)).run();
  }

  #storedLog(id: string) {
    const row = this.db.select().from(wearLog).where(isOwnRecord(wearLog, id)).get();
    return row && fromRow(row);
  }
}
