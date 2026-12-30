import { randomUUID } from 'node:crypto';
import { hashPassword, verifyPassword } from 'better-auth/crypto';
import { and, eq } from 'drizzle-orm';
import { AppError } from '../../../domain/app-error.ts';
import { OWNER, runAsUser } from '../../current-user.ts';
import { accounts, users, values } from '../../database/schema/index.ts';
import { hasAccess, REMOVED } from './access.ts';
import { cleanName, getLocalEmail, looksLike, NOBODY, normaliseName } from './local-names.ts';
import { PasswordTries } from './password-tries.ts';
import type { People } from './people.ts';

const PASSWORD = 'credential';

export class LocalPeople {
  people: People;
  tries = new PasswordTries();

  constructor(people: People) {
    this.people = people;
  }

  getAll() {
    const { db } = this.people;
    return this.people.getAll().filter(user => hasAccess(db, user));
  }

  isNew(): boolean {
    const everybody = this.people.getAll();
    return everybody.length === 1 && everybody[0].email === NOBODY;
  }

  async setUp(name: string, password: string) {
    const hash = await hashPassword(password);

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

  async add(name: string, password?: string): Promise<string> {
    const hash = password && (await hashPassword(password));
    const { db } = this.people;
    const email = getLocalEmail(name);
    const known = db.select().from(users).where(eq(users.email, email)).get();
    const isTaken = this.getAll().some(user => user.email === email || looksLike(user.name, name));
    if (isTaken) {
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

  remove(userId: string) {
    this.getOrFail(userId);

    if (userId === OWNER) {
      throw new AppError(400, 'owner', 'The owner of this server can’t be removed.');
    }

    const { db, store } = this.people;
    runAsUser(userId, () => store.setValue(REMOVED, true));

    db.delete(accounts)
      .where(and(eq(accounts.userId, userId), eq(accounts.providerId, PASSWORD)))
      .run();

    this.people.signOutEverywhere(userId);
  }

  findEmail(name: string): string {
    const email = getLocalEmail(name);
    const isKnown = this.people.getAll().some(user => user.email === email);
    return isKnown ? email : getLocalEmail(cleanName(name));
  }

  hasPassword(userId: string): boolean {
    return !!this.#passwordOf(userId);
  }

  checkPassword(userId: string, password: string): Promise<boolean> {
    return this.tries.check(this.getOrFail(userId).email, async () => {
      const hash = this.#passwordOf(userId);
      return !!hash && (await verifyPassword({ hash, password }));
    });
  }

  async changePassword(userId: string, password: string) {
    const hash = await hashPassword(password);
    this.getOrFail(userId);
    this.#savePassword(userId, hash);
    this.people.endSessions(userId);
  }

  getOrFail(userId: string) {
    const user = this.#find(userId);
    if (!user || !hasAccess(this.people.db, user)) {
      throw new AppError(404, 'not_found', 'This person no longer has an account here.');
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
