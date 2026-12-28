import { and, eq } from 'drizzle-orm';
import type { Db } from '../../database/db.ts';
import { values } from '../../database/schema/index.ts';
import { isAllowed } from './addresses.ts';
import { getSignInWay } from './sign-in-way.ts';

/** Kept with somebody who was removed in the app. Their wardrobe stays, for when they are added again. */
export const REMOVED = 'sign-in:removed';

/** Whether somebody who has a wardrobe here may use it. With Google the list in the settings of the server decides, else whether they were removed in the app. */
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
