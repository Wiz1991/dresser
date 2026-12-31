import { randomUUID } from 'node:crypto';
import { hashPassword, verifyPassword } from 'better-auth/crypto';
import { and, eq } from 'drizzle-orm';
import type { Db } from '../../database/db.ts';
import { accounts } from '../../database/schema/index.ts';
import { PasswordTries } from './password-tries.ts';

const PASSWORD = 'credential';

const isPasswordOf = (userId: string) =>
  and(eq(accounts.userId, userId), eq(accounts.providerId, PASSWORD));

export class Passwords {
  db: Db;
  tries = new PasswordTries();

  constructor(db: Db) {
    this.db = db;
  }

  has(userId: string): boolean {
    return !!this.#getHash(userId);
  }

  isRight(user: { id: string; email: string }, password: string): Promise<boolean> {
    return this.tries.check(user.email, async () => {
      const hash = this.#getHash(user.id);
      return !!hash && (await verifyPassword({ hash, password }));
    });
  }

  async save(userId: string, password: string) {
    const hash = await hashPassword(password);
    const now = new Date();

    this.db.transaction(transaction => {
      transaction.delete(accounts).where(isPasswordOf(userId)).run();

      transaction
        .insert(accounts)
        .values({
          id: randomUUID(),
          userId,
          accountId: userId,
          providerId: PASSWORD,
          password: hash,
          createdAt: now,
          updatedAt: now,
        })
        .run();
    });
  }

  remove(userId: string) {
    this.db.delete(accounts).where(isPasswordOf(userId)).run();
  }

  #getHash(userId: string) {
    return this.db
      .select({ password: accounts.password })
      .from(accounts)
      .where(isPasswordOf(userId))
      .get()?.password;
  }
}
