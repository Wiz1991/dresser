import { randomBytes } from 'node:crypto';
import { AppError } from '@komoda/domain/app-error.ts';
import type { State } from '@komoda/domain/types.ts';
import { asc, eq } from 'drizzle-orm';
import { hasAnalytics } from '../../analytics/analytics-access.ts';
import { getCurrentUserId, OWNER, runAsUser } from '../../current-user.ts';
import type { Db } from '../../database/db.ts';
import { accounts, sessions, shareKeys, users, values } from '../../database/schema/index.ts';
import type { Store } from '../../database/store/store.ts';
import { getLegalPages } from '../../server-settings.ts';
import { hasAccess, isRegistered, REMOVED } from './access.ts';
import { getOwnerEmail, hasEmailSignIn, normaliseEmail } from './addresses.ts';
import { getBodyConsent } from './body-consent.ts';
import { cleanName } from './clean-name.ts';
import { sha256 } from './hash.ts';
import { PairingCodes } from './pairing-codes.ts';
import { Passwords } from './passwords.ts';
import { Tablets } from './tablets.ts';

class ShareKeys {
  db: Db;

  constructor(db: Db) {
    this.db = db;
  }

  create(userId: string): string {
    const key = randomBytes(24).toString('base64url');
    const row = { hash: sha256(key), created: Date.now(), used: null };

    this.db
      .insert(shareKeys)
      .values({ userId, ...row })
      .onConflictDoUpdate({ target: shareKeys.userId, set: row })
      .run();

    return key;
  }

  getOwner(key: string): string | null {
    const found = this.db
      .select({ userId: shareKeys.userId, email: users.email })
      .from(shareKeys)
      .innerJoin(users, eq(users.id, shareKeys.userId))
      .where(eq(shareKeys.hash, sha256(key)))
      .get();

    return found && hasAccess(this.db, { id: found.userId, email: found.email })
      ? found.userId
      : null;
  }

  markUsed(userId: string) {
    this.db.update(shareKeys).set({ used: Date.now() }).where(eq(shareKeys.userId, userId)).run();
  }

  getInfo(userId: string) {
    const row = this.db
      .select({ created: shareKeys.created, used: shareKeys.used })
      .from(shareKeys)
      .where(eq(shareKeys.userId, userId))
      .get();

    return row ?? null;
  }

  remove(userId: string) {
    this.db.delete(shareKeys).where(eq(shareKeys.userId, userId)).run();
  }
}

const NOBODY = 'nobody@dresser.invalid';

const getFirstName = (name?: string) => name?.split(' ')[0];

export class People {
  db: Db;
  store: Store;
  tablets: Tablets;
  codes = new PairingCodes();
  shareKeys: ShareKeys;
  passwords: Passwords;
  #startSteps: (() => unknown)[] = [];

  constructor(db: Db, store: Store) {
    this.db = db;
    this.store = store;
    this.tablets = new Tablets(db, store);
    this.shareKeys = new ShareKeys(db);
    this.passwords = new Passwords(db);
    this.#ensureOwner();
    this.#signOutUnlisted();
  }

  #ensureOwner() {
    const now = new Date();
    const owner = this.db.select().from(users).where(eq(users.id, OWNER)).get();
    const email = getOwnerEmail() || owner?.email || NOBODY;
    if (owner?.email === email) {
      return;
    }

    if (this.db.select({ id: users.id }).from(users).where(eq(users.email, email)).get()) {
      throw new Error(
        'OWNER_EMAIL belongs to somebody who already has a wardrobe of their own here. Take this address off the list first, or use another one.',
      );
    }

    if (!owner) {
      this.db
        .insert(users)
        .values({ id: OWNER, name: '', email, emailVerified: true, createdAt: now, updatedAt: now })
        .run();

      return;
    }

    this.db
      .update(users)
      .set({ email, emailVerified: true, updatedAt: now })
      .where(eq(users.id, OWNER))
      .run();

    this.db.delete(accounts).where(eq(accounts.userId, OWNER)).run();
    this.db.delete(sessions).where(eq(sessions.userId, OWNER)).run();
    this.shareKeys.remove(OWNER);
  }

  #signOutUnlisted() {
    for (const user of this.getRemoved()) {
      this.signOutEverywhere(user.id);
    }
  }

  endSessions(userId: string) {
    this.db.delete(sessions).where(eq(sessions.userId, userId)).run();
  }

  signOutEverywhere(userId: string) {
    this.endSessions(userId);
    this.shareKeys.remove(userId);
    this.codes.forget(userId);

    for (const hash of this.tablets.getHashes(userId)) {
      this.tablets.removePerson(hash, userId);
    }
  }

  getOrFail(userId: string) {
    const user = this.getAll().find(({ id }) => id === userId);
    if (!user || !hasAccess(this.db, user)) {
      throw new AppError(404, 'not_found', 'This person no longer has an account here.');
    }

    return user;
  }

  async changePassword(userId: string, password: string) {
    this.getOrFail(userId);
    await this.passwords.save(userId, password);
    this.endSessions(userId);
  }

  remove(userId: string) {
    runAsUser(userId, () => this.store.setValue(REMOVED, true));
    this.passwords.remove(userId);
    this.signOutEverywhere(userId);
  }

  getAll() {
    return this.db
      .select({ id: users.id, name: users.name, email: users.email })
      .from(users)
      .orderBy(asc(users.createdAt))
      .all();
  }

  getRemoved() {
    return this.getAll().filter(user => user.id !== OWNER && !hasAccess(this.db, user));
  }

  isRegistered(userId: string) {
    return isRegistered(this.db, userId);
  }

  runForAll(step: () => unknown) {
    this.#startSteps.push(step);

    for (const user of this.getAll()) {
      runAsUser(user.id, step);
    }
  }

  prepareWardrobe(userId: string) {
    this.#fillInSettingsName(userId);

    runAsUser(userId, () => {
      for (const step of this.#startSteps) {
        step();
      }
    });
  }

  fillInName(email: string, name: string) {
    const user = this.db
      .select({ id: users.id, name: users.name })
      .from(users)
      .where(eq(users.email, normaliseEmail(email)))
      .get();
    if (!user || user.name || !name) {
      return;
    }

    this.db.update(users).set({ name }).where(eq(users.id, user.id)).run();
    this.#fillInSettingsName(user.id);
  }

  #fillInSettingsName(userId: string) {
    const name = this.getAll().find(user => user.id === userId)?.name;
    if (!name) {
      return;
    }

    runAsUser(userId, () => {
      if (!this.store.getSettings().name) {
        this.store.change(() => this.store.setSettings({ name: getFirstName(name) }));
      }
    });
  }

  getDistinctNames(userIds: string[]): string[] {
    const choices = userIds.map(id => this.#getNameChoices(id));
    const toKey = (name: string) => name.toLowerCase();

    const isDistinct = (name: string, step: number) =>
      choices.filter(names => toKey(names[step]) === toKey(name)).length === 1;

    return choices.map(names => names.find(isDistinct) ?? names[names.length - 1]);
  }

  #getNameChoices(userId: string): string[] {
    const user = this.db
      .select({ name: users.name, email: users.email })
      .from(users)
      .where(eq(users.id, userId))
      .get();

    const fullName = cleanName(user?.name ?? '');

    const short =
      cleanName(runAsUser(userId, () => this.store.getSettings().name) ?? '') ||
      getFirstName(fullName) ||
      user?.email.split('@')[0] ||
      '?';

    const withDetail = (detail = '') =>
      detail.toLowerCase().startsWith(short.toLowerCase()) ? detail : `${short} (${detail})`;

    return [short, withDetail(fullName || user?.email), withDetail(user?.email)];
  }

  getProfile(tabletHash?: string): Pick<State, 'who' | 'me' | 'wall'> {
    return tabletHash ? this.#tabletView(tabletHash) : this.#personView();
  }

  #tabletView(hash: string): Pick<State, 'who' | 'wall'> {
    const who = getCurrentUserId();
    const onTablet = this.tablets.getPeople(hash);
    const canSomebodyBeAdded = this.getAll().length > 1;
    if (onTablet.length <= 1 && !canSomebodyBeAdded) {
      return { who };
    }

    const names = this.getDistinctNames(onTablet.map(({ userId }) => userId));

    return {
      who,
      wall: onTablet.map(({ userId }, index) => ({
        id: userId,
        name: names[index],
        on: userId === who,
      })),
    };
  }

  #personView(): Pick<State, 'who' | 'me'> {
    const who = getCurrentUserId();

    const user = this.db
      .select({ name: users.name, email: users.email })
      .from(users)
      .where(eq(users.id, who))
      .get();

    return {
      who,
      me: {
        name: user?.name ?? '',
        email: user?.email ?? '',
        admin: who === OWNER,
        ...(hasEmailSignIn() && { hasPassword: this.passwords.has(who) }),
        legal: getLegalPages(),
        ...(hasAnalytics() && { isCounted: true }),
        bodyConsent: getBodyConsent(this.store),
      },
    };
  }

  getStoredValues<T>(key: string): T[] {
    return this.db
      .select({ value: values.value })
      .from(values)
      .where(eq(values.key, key))
      .all()
      .map(({ value }) => JSON.parse(value) as T);
  }
}
