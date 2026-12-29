import { and, eq } from 'drizzle-orm';
import type { Db } from '../../database/db.ts';
import { users, values } from '../../database/schema/index.ts';
import { isSignUpOpen } from '../../server-settings.ts';
import { isAllowed } from './addresses.ts';
import { getSignInWay } from './sign-in-way.ts';
import { getSignUp } from './sign-up.ts';

export const REMOVED = 'sign-in:removed';

export const isRegistered = (db: Db, userId: string) =>
  !!db.select({ id: users.id }).from(users).where(eq(users.id, userId)).get();

export function hasAccess(db: Db, user: { id: string; email: string }): boolean {
  if (getSignInWay() === 'google') {
    return isAllowed(user.email) || (hasSignedUp(db, user.id) && !isRemoved(db, user.id));
  }

  return !isRemoved(db, user.id);
}

function hasSignedUp(db: Db, userId: string): boolean {
  const signUp = getSignUp(db, userId);
  return !!signUp && (!!signUp.agreed || isSignUpOpen());
}

function isRemoved(db: Db, userId: string): boolean {
  const removed = db
    .select({ key: values.key })
    .from(values)
    .where(and(eq(values.userId, userId), eq(values.key, REMOVED)))
    .get();

  return !!removed;
}
