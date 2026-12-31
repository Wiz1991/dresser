import { type DrizzleSqliteDODatabase, drizzle } from 'drizzle-orm/durable-sqlite';
import { migrate } from './migrate.ts';
import * as schema from './schema/index.ts';
import { watchReads } from './watch-reads.ts';

export type Db = DrizzleSqliteDODatabase<typeof schema> & { $client: DurableObjectStorage };

export function openDb(storage: DurableObjectStorage): Db {
  migrate(storage);
  return drizzle(watchReads(storage), { schema });
}
