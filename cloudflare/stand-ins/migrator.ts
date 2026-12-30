import migrations from 'komoda:migrations';
import { getStorage } from '../app/storage/storage.ts';

export function migrate() {
  const storage = getStorage();

  storage.sql.exec(
    'create table if not exists __drizzle_migrations (id integer primary key autoincrement, hash text not null, created_at numeric)',
  );

  const [last] = storage.sql.exec('select max(created_at) at from __drizzle_migrations').toArray();

  storage.transactionSync(() => {
    storage.sql.exec('pragma defer_foreign_keys = on');

    for (const { at, hash, statements } of migrations) {
      if (Number(last?.at ?? 0) >= at) {
        continue;
      }

      for (const statement of statements) {
        storage.sql.exec(statement);
      }

      storage.sql.exec(
        'insert into __drizzle_migrations (hash, created_at) values (?, ?)',
        hash,
        at,
      );
    }
  });
}

export const readMigrationFiles = () => [];
