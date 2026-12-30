import { eq } from 'drizzle-orm';
import { getCurrentUserId, runAsUser } from '../../current-user.ts';
import type { Db } from '../../database/db.ts';
import { users } from '../../database/schema/index.ts';
import type { Store } from '../../database/store/store.ts';
import { getPersonLimit, getPlanLimits, hasPlans, type Plan } from '../../server-settings.ts';
import { isAllowed } from './addresses.ts';
import { getSignUp } from './sign-up.ts';

const STORED = 'plan';

export function getPlan(store: Store): Plan | null {
  const isWithPlan = hasPlans() && hasSignedUpAlone(store.db, getCurrentUserId());
  return isWithPlan ? (store.getValue<Plan>(STORED) ?? 'free') : null;
}

export const setPlan = (store: Store, userId: string, plan: Plan) =>
  runAsUser(userId, () => store.setValue(STORED, plan));

function hasSignedUpAlone(db: Db, userId: string): boolean {
  if (!getSignUp(db, userId)) {
    return false;
  }

  const user = db.select({ email: users.email }).from(users).where(eq(users.id, userId)).get();
  return !!user && !isAllowed(user.email);
}

export function getStorageLimit(store: Store): number | null {
  const plan = getPlan(store);
  return plan ? (getPlanLimits(plan).storage ?? null) : getPersonLimit('storageMb');
}
