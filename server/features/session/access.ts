import { and, eq } from 'drizzle-orm';
import type { Db } from '../../database/db.ts';
import { users, values } from '../../database/schema/index.ts';
import { isAllowed } from './addresses.ts';
import { getSignInWay } from './sign-in-way.ts';

export const REMOVED = 'sign-in:removed';

export const isRegistered = (db: Db, userId: string) =>
  !!db.select({ id: users.id }).from(users).where(eq(users.id, userId)).get();

export function hasAccess(db: Db, user: { id: string; email: string }): boolean {
  if (getSignInWay() === 'google') {
    return isAllowed(user.email);
  }

  const removed = db
    .select({ key: values.key })
    .from(values)
    .where(and(eq(values.userId, user.id), eq(values.key, REMOVED)))
    .get();

  return !removed;
}
