import list from '../../migrations/migrations.js';

const BREAK = '--> statement-breakpoint';

const TABLE =
  'create table if not exists __drizzle_migrations (id integer primary key autoincrement, hash text not null, created_at numeric)';

const LAST = 'select max(created_at) at from __drizzle_migrations';
const DONE = "insert into __drizzle_migrations (hash, created_at) values ('', ?)";

export function migrate(storage: DurableObjectStorage, { journal, migrations } = list) {
  const { sql } = storage;
  sql.exec(TABLE);
  const last = Number(sql.exec(LAST).one().at ?? 0);
  const left = journal.entries.filter(({ when }) => when > last);

  storage.transactionSync(() => {
    sql.exec('pragma defer_foreign_keys = on');

    for (const { idx, when } of left) {
      for (const statement of migrations[`m${String(idx).padStart(4, '0')}`].split(BREAK)) {
        sql.exec(statement);
      }

      sql.exec(DONE, when);
    }
  });
}
