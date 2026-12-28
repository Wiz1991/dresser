// People on a server that does not use Google: they are made, given a password and removed here, and not in the settings of the server.
import { randomUUID } from 'node:crypto';
import { hashPassword, verifyPassword } from 'better-auth/crypto';
import { and, eq } from 'drizzle-orm';
import { AppError } from '../../../domain/fail.ts';
import { OWNER, runAsUser } from '../../current-user.ts';
import { accounts, users, values } from '../../database/schema/index.ts';
import { hasAccess, REMOVED } from './access.ts';
import { getLocalEmail, NOBODY, normaliseName } from './local-names.ts';
import type { People } from './people.ts';

/** The name Better Auth has for a sign-in with a password. */
const PASSWORD = 'credential';

export class LocalPeople {
  people: People;
  constructor(people: People) {
    this.people = people;
  }

  /** Everybody who may come in. */
  getAll() {
    const { db } = this.people;
    return this.people.getAll().filter(user => hasAccess(db, user));
  }

  /** Nobody has used this server yet, so whoever opens it first makes it theirs. */
  isNew(): boolean {
    const everybody = this.people.getAll();
    return everybody.length === 1 && everybody[0].email === NOBODY;
  }

  /** The first person of a new server. */
  async setUp(name: string, password: string) {
    const hash = await hashPassword(password);
    // looked at after the wait: two may be doing this at once
    if (!this.isNew()) {
      throw new AppError(
        409,
        'set_up',
        'Somebody has already set up this server. Sign in instead.',
      );
    }
    this.nameOwner(name);
    this.#savePassword(OWNER, hash);
    this.people.prepareWardrobe(OWNER);
  }

  nameOwner(name: string) {
    const owner = { name: normaliseName(name), email: getLocalEmail(name), updatedAt: new Date() };
    this.people.db.update(users).set(owner).where(eq(users.id, OWNER)).run();
  }

  /** Adds somebody, or lets in again who was removed: the same name finds the same wardrobe. */
  async add(name: string, password?: string): Promise<string> {
    const hash = password && (await hashPassword(password));
    const { db } = this.people;
    const email = getLocalEmail(name);
    const known = db.select().from(users).where(eq(users.email, email)).get();
    if (known && hasAccess(db, known)) {
      throw new AppError(409, 'name_taken', 'Somebody here already has that name.');
    }
    const id = known?.id ?? randomUUID();
    if (known) {
      db.delete(values)
        .where(and(eq(values.userId, id), eq(values.key, REMOVED)))
        .run();
    } else {
      const now = new Date();
      const user = { id, name: normaliseName(name), email, emailVerified: true };
      db.insert(users)
        .values({ ...user, createdAt: now, updatedAt: now })
        .run();
      this.people.prepareWardrobe(id);
    }
    if (hash) {
      this.#savePassword(id, hash);
    }
    return id;
  }

  /** Out everywhere, at once. The wardrobe stays. */
  remove(userId: string) {
    this.getOrFail(userId);
    if (userId === OWNER) {
      throw new AppError(400, 'owner', 'The owner of this server cannot be removed.');
    }
    const { db, store } = this.people;
    runAsUser(userId, () => store.setValue(REMOVED, true));
    db.delete(accounts)
      .where(and(eq(accounts.userId, userId), eq(accounts.providerId, PASSWORD)))
      .run();
    this.people.signOutEverywhere(userId);
  }

  hasPassword(userId: string): boolean {
    return !!this.#passwordOf(userId);
  }

  async isPassword(userId: string, password: string): Promise<boolean> {
    const hash = this.#passwordOf(userId);
    return !!hash && (await verifyPassword({ hash, password }));
  }

  /** A new password ends every sign-in made with the old one. */
  async changePassword(userId: string, password: string) {
    const hash = await hashPassword(password);
    this.getOrFail(userId);
    this.#savePassword(userId, hash);
    this.people.endSessions(userId);
  }

  /** Somebody who may come in. */
  getOrFail(userId: string) {
    const user = this.#find(userId);
    if (!user || !hasAccess(this.people.db, user)) {
      throw new AppError(404, 'not_found', 'That person is not here.');
    }
    return user;
  }

  #find(userId: string) {
    return this.people.db.select().from(users).where(eq(users.id, userId)).get();
  }

  #passwordOf(userId: string) {
    return this.people.db
      .select({ password: accounts.password })
      .from(accounts)
      .where(and(eq(accounts.userId, userId), eq(accounts.providerId, PASSWORD)))
      .get()?.password;
  }

  #savePassword(userId: string, password: string) {
    const { db } = this.people;
    const now = new Date();
    const mine = and(eq(accounts.userId, userId), eq(accounts.providerId, PASSWORD));
    db.transaction(transaction => {
      transaction.delete(accounts).where(mine).run();
      transaction
        .insert(accounts)
        .values({
          id: randomUUID(),
          userId,
          accountId: userId,
          providerId: PASSWORD,
          password,
          createdAt: now,
          updatedAt: now,
        })
        .run();
    });
  }
}
