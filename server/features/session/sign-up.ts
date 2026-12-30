import { and, eq } from 'drizzle-orm';
import { runAsUser } from '../../current-user.ts';
import type { Db } from '../../database/db.ts';
import { values } from '../../database/schema/index.ts';
import type { Store } from '../../database/store/store.ts';
import { getLegalPages, isSignUpOpen } from '../../server-settings.ts';
import { isAllowed } from './addresses.ts';

const SIGN_UP = 'sign-up';

export interface SignUp {
  at: number;
  agreed?: number;
  terms?: string;
}

export function getSignUp(db: Db, userId: string): SignUp | null {
  const row = db
    .select({ value: values.value })
    .from(values)
    .where(and(eq(values.userId, userId), eq(values.key, SIGN_UP)))
    .get();

  return row ? (JSON.parse(row.value) as SignUp) : null;
}

export function rememberSignUp(store: Store, user: { id: string; email: string }) {
  if (isSignUpOpen() && !isAllowed(user.email)) {
    runAsUser(user.id, () => store.setValue(SIGN_UP, { at: Date.now() } satisfies SignUp));
  }
}

export const forgetSignUp = (store: Store, userId: string) =>
  runAsUser(userId, () => store.setValue(SIGN_UP, null));

export function mustAgree(db: Db, userId: string): boolean {
  const signUp = getSignUp(db, userId);
  return !!signUp && !signUp.agreed;
}

export function agree(store: Store, userId: string) {
  const signUp = getSignUp(store.db, userId);

  if (signUp && !signUp.agreed) {
    const agreed: SignUp = {
      ...signUp,
      agreed: Date.now(),
      terms: getLegalPages()?.terms,
    };

    runAsUser(userId, () => store.setValue(SIGN_UP, agreed));
  }
}
