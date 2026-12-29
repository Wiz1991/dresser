import { randomBytes } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { and, asc, eq, gte } from 'drizzle-orm';
import { AppError } from '../../../domain/app-error.ts';
import { runAsUser } from '../../current-user.ts';
import type { Db } from '../../database/db.ts';
import { users, walls, wallUsers } from '../../database/schema/index.ts';
import type { Store } from '../../database/store/store.ts';
import { isDiskFull } from '../../storage/disk-full.ts';
import { hasAccess } from './access.ts';
import { sha256 } from './hash.ts';

export const WALL_COOKIE = 'dresser_wall';
const YEAR = 365 * 864e5;
export const WALL_COOKIE_AGE = YEAR / 1000;
const SEEN_EVERY = 10 * 60_000;

interface Wall {
  hash: string;
  userId: string;
  tablet: string;
}

export const readTabletToken = (request: IncomingMessage) =>
  /(?:^|;)\s*dresser_wall=([\w-]+)/.exec(request.headers.cookie ?? '')?.[1];

export class Tablets {
  db: Db;
  store: Store;

  constructor(db: Db, store: Store) {
    this.db = db;
    this.store = store;
  }

  getTablet(request: IncomingMessage): Wall | null {
    const token = readTabletToken(request);
    if (!token) {
      return null;
    }

    const now = Date.now();

    const wall = this.db
      .select({
        hash: walls.hash,
        userId: walls.userId,
        tablet: wallUsers.tablet,
        seen: walls.seen,
        email: users.email,
      })
      .from(walls)
      .innerJoin(users, eq(users.id, walls.userId))
      .innerJoin(wallUsers, and(eq(wallUsers.hash, walls.hash), eq(wallUsers.userId, walls.userId)))
      .where(and(eq(walls.hash, sha256(token)), gte(walls.expires, now)))
      .get();
    if (!wall || !hasAccess(this.db, { id: wall.userId, email: wall.email })) {
      return null;
    }

    if (now - wall.seen > SEEN_EVERY) {
      try {
        this.#markSeen(wall.hash, now);
      } catch (error) {
        if (!isDiskFull(error)) {
          throw error;
        }
      }
    }

    return wall;
  }

  #markSeen(hash: string, now: number) {
    this.db
      .update(walls)
      .set({ seen: now, expires: now + YEAR })
      .where(eq(walls.hash, hash))
      .run();

    for (const person of this.getPeople(hash)) {
      runAsUser(person.userId, () => {
        const tablet = this.store.get('tablet', person.tablet);
        if (tablet) {
          this.store.save('tablet', { ...tablet, seen: now });
        }
      });
    }
  }

  getPeople(hash: string) {
    return this.db
      .select({ userId: wallUsers.userId, tablet: wallUsers.tablet, name: users.name })
      .from(wallUsers)
      .innerJoin(users, eq(users.id, wallUsers.userId))
      .where(eq(wallUsers.hash, hash))
      .orderBy(asc(users.createdAt))
      .all();
  }

  addTablet(userId: string, tablet: string) {
    const token = randomBytes(32).toString('base64url');
    const hash = sha256(token);
    const now = Date.now();

    this.db
      .insert(walls)
      .values({ hash, userId, created: now, seen: now, expires: now + YEAR })
      .run();

    this.db.insert(wallUsers).values({ hash, userId, tablet }).run();
    return token;
  }

  addPerson(hash: string, userId: string, tablet: string) {
    this.db
      .insert(wallUsers)
      .values({ hash, userId, tablet })
      .onConflictDoUpdate({ target: [wallUsers.hash, wallUsers.userId], set: { tablet } })
      .run();

    this.show(hash, userId);
  }

  show(hash: string, userId: string) {
    if (!this.getPeople(hash).some(person => person.userId === userId)) {
      throw new AppError(404, 'not_found', 'That person is not on this tablet.');
    }

    this.db.update(walls).set({ userId }).where(eq(walls.hash, hash)).run();
  }

  removePerson(hash: string, userId: string) {
    this.db
      .delete(wallUsers)
      .where(and(eq(wallUsers.hash, hash), eq(wallUsers.userId, userId)))
      .run();

    const next = this.getPeople(hash)[0];

    const shown = this.db
      .select({ userId: walls.userId })
      .from(walls)
      .where(eq(walls.hash, hash))
      .get();

    if (!next) {
      this.signOut(hash);
    } else if (shown?.userId === userId) {
      this.show(hash, next.userId);
    }
  }

  getHashes(userId: string, tablet?: string): string[] {
    return this.db
      .select({ hash: wallUsers.hash })
      .from(wallUsers)
      .where(and(eq(wallUsers.userId, userId), tablet ? eq(wallUsers.tablet, tablet) : undefined))
      .all()
      .map(row => row.hash);
  }

  leave(hash: string) {
    for (const person of this.getPeople(hash)) {
      runAsUser(person.userId, () =>
        this.store.change(() => this.store.delete('tablet', person.tablet)),
      );
    }

    this.signOut(hash);
  }

  signOut(hash: string) {
    this.db.delete(walls).where(eq(walls.hash, hash)).run();
  }

  reloadTablets(hashes: string[]) {
    const userIds = hashes.flatMap(hash => this.getPeople(hash).map(person => person.userId));

    for (const userId of new Set(userIds)) {
      runAsUser(userId, () => this.store.notifyScreens());
    }
  }
}
