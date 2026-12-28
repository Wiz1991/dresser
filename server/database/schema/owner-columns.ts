import { type AnySQLiteColumn, primaryKey, text } from 'drizzle-orm/sqlite-core';
import { users } from './users.ts';

export const ownerColumn = () =>
  text('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' });

export const ownedColumns = () => ({ userId: ownerColumn(), id: text('id').notNull() });

export const ownedKey = (table: { userId: AnySQLiteColumn; id: AnySQLiteColumn }) => [
  primaryKey({ columns: [table.userId, table.id] }),
];
