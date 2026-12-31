import { AppError } from '@komoda/domain/app-error.ts';
import { and, asc, count, eq, getTableColumns, inArray, lt, lte, or, sql } from 'drizzle-orm';
import type { Analytics } from '../analytics/analytics.ts';
import { runAsTask } from '../analytics/task.ts';
import { getCurrentUserId, OWNER, runAsUser } from '../current-user.ts';
import { jobs, users } from '../database/schema/index.ts';
import { createId } from '../database/store/id.ts';
import type { Store } from '../database/store/store.ts';
import { hasAccess, isRegistered } from '../features/session/access.ts';
import { isDiskFull } from '../storage/disk-full.ts';
import { isStorageUnavailable } from '../storage/storage.ts';

const SHARED_LANE = 'cpu';
export const SHARED_AT_ONCE = Number(process.env.DRESSER_PHOTOS_AT_ONCE) || 2;
const MOST_AT_ONCE = 4;
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const POLL_EVERY = 5000;
const KEEP_FINISHED_FOR = 14 * DAY;
const WAIT_AT_STOP = 8000;
const INTERRUPTED = 'The server restarted before this was done. Try again.';

export class Retry extends Error {
  ms: number;

  constructor(message: string, ms = MINUTE) {
    super(message);
    this.ms = ms;
  }
}

type Job = typeof jobs.$inferSelect;
type Log = Record<'error' | 'info', (...details: any[]) => void>;

type Handler = {
  run: (payload: any, job: { id: string; tries: number }) => Promise<void>;
  tries: number;
  lane: string;
  atOnce: number;
  dead?: (payload: any, error: string) => void;
  retryOn?: string[];
};

interface HandlerOptions {
  tries?: number;
  lane?: string;
  atOnce?: number;
  dead?: Handler['dead'];
  retryOn?: string[];
}

const isJob = (job: Pick<Job, 'userId' | 'id'>) =>
  and(eq(jobs.userId, job.userId), eq(jobs.id, job.id));

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

const WAITED_FOR = [
  'draft.photos',
  'draft.link',
  'draft.receipt',
  'flatlay',
  'tryon',
  'style.advice',
  'deals.run',
];

export class Jobs {
  #handlers = new Map<string, Handler>();
  #busyLanes = new Map<string, number>();
  #running = new Set<Promise<void>>();
  #nextLook?: NodeJS.Timeout;
  #timers: NodeJS.Timeout[] = [];
  #isStopped = false;
  #sharedRunning = 0;
  #served = 0;
  #lastServed = new Map<string, number>();
  store: Store;
  log: Log;
  analytics?: Analytics;

  constructor(store: Store, log: Log, analytics?: Analytics) {
    this.store = store;
    this.log = log;
    this.analytics = analytics;
  }

  on(kind: string, run: Handler['run'], options: HandlerOptions = {}) {
    this.#handlers.set(kind, { tries: 3, lane: kind, atOnce: 1, ...options, run });
  }

  add(kind: string, payload: unknown = {}, options: { at?: number; key?: string } = {}) {
    const jobId = options.key ?? createId('j');

    if (!isRegistered(this.store.db, getCurrentUserId())) {
      return jobId;
    }

    const now = Date.now();

    const fresh = {
      state: 'queued' as const,
      payload,
      runAt: options.at ?? now,
      tries: 0,
      error: null,
    };

    this.store.db
      .insert(jobs)
      .values({ userId: getCurrentUserId(), id: jobId, kind, created: now, ...fresh })
      .onConflictDoUpdate({
        target: [jobs.userId, jobs.id],
        set: fresh,
        setWhere: inArray(jobs.state, ['done', 'failed']),
      })
      .run();

    this.#lookSoon();
    return jobId;
  }

  getOpenJobs(...kinds: string[]) {
    return this.store.db
      .select({ id: jobs.id, kind: jobs.kind, state: jobs.state, payload: jobs.payload })
      .from(jobs)
      .where(
        and(
          eq(jobs.userId, getCurrentUserId()),
          inArray(jobs.state, ['queued', 'running']),
          kinds.length ? inArray(jobs.kind, kinds) : undefined,
        ),
      )
      .all() as { id: string; kind: string; state: 'queued' | 'running'; payload: any }[];
  }

  cancel(...names: string[]) {
    this.store.db
      .delete(jobs)
      .where(
        and(
          eq(jobs.userId, getCurrentUserId()),
          eq(jobs.state, 'queued'),
          or(inArray(jobs.kind, names), inArray(jobs.id, names)),
        ),
      )
      .run();
  }

  clear(key: string) {
    this.store.db
      .delete(jobs)
      .where(
        and(
          isJob({ userId: getCurrentUserId(), id: key }),
          inArray(jobs.state, ['queued', 'done', 'failed']),
        ),
      )
      .run();
  }

  schedule(ms: number, work: () => unknown, first = 5000) {
    const round = () => this.#forEverybody(work);

    const start = setTimeout(() => {
      void round();

      if (!this.#isStopped) {
        this.#timers.push(setInterval(round, ms).unref());
      }
    }, first);

    this.#timers.push(start.unref());
  }

  async #forEverybody(work: () => unknown) {
    const everybody = this.store.db
      .select({ id: users.id, email: users.email })
      .from(users)
      .orderBy(asc(users.createdAt))
      .all()
      .filter(user => hasAccess(this.store.db, user));

    for (const user of everybody) {
      if (this.#isStopped) {
        return;
      }

      try {
        await runAsUser(user.id, async () => work());
      } catch (error) {
        this.log.error(error);
      }
    }
  }

  startWhenThereIsRoom() {
    try {
      this.start();
    } catch (error) {
      this.#logDiskFull(error);
      this.#timers.push(setTimeout(() => this.startWhenThereIsRoom(), POLL_EVERY).unref());
    }
  }

  #logDiskFull(error: unknown) {
    if (!isDiskFull(error)) {
      throw error;
    }

    this.log.error(error);
  }

  start() {
    this.#takeUpInterrupted();
    this.#forgetFinished();
    this.#lookSoon();

    this.#timers.push(
      setInterval(() => this.#lookSoon(), POLL_EVERY).unref(),
      setInterval(() => {
        try {
          this.#forgetFinished();
        } catch (error) {
          this.#logDiskFull(error);
        }
      }, DAY).unref(),
    );
  }

  #takeUpInterrupted() {
    const interrupted = this.store.db.select().from(jobs).where(eq(jobs.state, 'running')).all();

    for (const job of interrupted) {
      const handler = this.#handlers.get(job.kind);
      const isUsedUp = !!handler && job.tries >= handler.tries;

      this.store.db
        .update(jobs)
        .set(isUsedUp ? { state: 'failed', error: INTERRUPTED } : { state: 'queued' })
        .where(isJob(job))
        .run();

      if (isUsedUp) {
        this.log.error({ job: job.kind, err: INTERRUPTED }, 'job failed');

        try {
          runAsUser(job.userId, () => handler.dead?.(job.payload, INTERRUPTED));
        } catch (error) {
          this.log.error(error);
        }
      }
    }
  }

  #giveBackRunning() {
    this.store.db
      .update(jobs)
      .set({ state: 'queued', tries: sql`max(${jobs.tries} - 1, 0)` })
      .where(eq(jobs.state, 'running'))
      .run();
  }

  #forgetFinished() {
    this.store.db
      .delete(jobs)
      .where(
        and(
          inArray(jobs.state, ['done', 'failed']),
          lt(jobs.created, Date.now() - KEEP_FINISHED_FOR),
        ),
      )
      .run();
  }

  #lookSoon() {
    if (this.#nextLook || this.#isStopped) {
      return;
    }

    this.#nextLook = setTimeout(() => {
      this.#nextLook = undefined;

      try {
        this.#startDue();
      } catch (error) {
        this.#logDiskFull(error);
      }
    }, 5);
  }

  #startDue() {
    const shared: Job[] = [];

    for (const job of this.#getNextOfEverybody()) {
      const handler = this.#handlers.get(job.kind);
      if (!handler) {
        continue;
      }

      const lane = `${job.userId} ${handler.lane}`;

      if (handler.lane === SHARED_LANE) {
        shared.push(job);
      } else if (this.#countBusy(lane) < handler.atOnce) {
        this.#startOne(job, handler, () => this.#busyLanes.set(lane, this.#countBusy(lane) - 1));
        this.#busyLanes.set(lane, this.#countBusy(lane) + 1);
      }
    }

    this.#startShared(shared);
  }

  #countBusy(lane: string) {
    return this.#busyLanes.get(lane) ?? 0;
  }

  #getNextOfEverybody(): Job[] {
    const { db } = this.store;

    const lines = db
      .select({
        ...getTableColumns(jobs),
        place:
          sql<number>`row_number() over (partition by ${jobs.userId}, ${jobs.kind} order by ${jobs.runAt}, ${jobs.created})`.as(
            'place',
          ),
      })
      .from(jobs)
      .where(and(eq(jobs.state, 'queued'), lte(jobs.runAt, Date.now())))
      .as('lines');

    const next = db
      .select()
      .from(lines)
      .where(lte(lines.place, Math.max(SHARED_AT_ONCE, MOST_AT_ONCE)))
      .orderBy(asc(lines.runAt), asc(lines.created))
      .all();

    return this.#withoutRemovedPeople(next);
  }

  #withoutRemovedPeople(waiting: Job[]): Job[] {
    const { db } = this.store;
    const userIds = [...new Set(waiting.map(({ userId }) => userId))];

    const removed = db
      .select({ id: users.id, email: users.email })
      .from(users)
      .where(inArray(users.id, userIds))
      .all()
      .filter(user => user.id !== OWNER && !hasAccess(db, user))
      .map(({ id }) => id);

    return waiting.filter(({ userId }) => !removed.includes(userId));
  }

  #startShared(waiting: Job[]) {
    const getTurn = ({ userId }: Job) => this.#lastServed.get(userId) ?? 0;

    while (waiting.length && this.#sharedRunning < SHARED_AT_ONCE) {
      waiting.sort((a, b) => getTurn(a) - getTurn(b));
      const job = waiting.shift()!;

      this.#startOne(job, this.#handlers.get(job.kind)!, () => {
        this.#sharedRunning--;
      });

      this.#sharedRunning++;
      this.#lastServed.set(job.userId, ++this.#served);
    }
  }

  #startOne(job: Job, handler: Handler, leaveLane: () => void) {
    this.store.db
      .update(jobs)
      .set({ state: 'running', tries: sql`${jobs.tries} + 1` })
      .where(isJob(job))
      .run();

    const running = runAsUser(job.userId, async () => {
      try {
        await this.#perform(job, handler);
      } finally {
        leaveLane();
        this.#lookSoon();
      }
    }).catch(error => {
      if (!this.#isStopped) {
        this.#logDiskFull(error);
      }
    });

    this.#running.add(running);
    running.finally(() => this.#running.delete(running));
  }

  async #perform(job: Job, handler: Handler) {
    try {
      await runAsTask(job.kind, () =>
        handler.run(job.payload, { id: job.id, tries: job.tries + 1 }),
      );
    } catch (error) {
      if (isRegistered(this.store.db, job.userId)) {
        await this.#afterFailure(job, handler, error);
      }

      return;
    }

    await this.#saveEnd(job, { state: 'done', done: Date.now(), error: null });

    if (WAITED_FOR.includes(job.kind)) {
      const seconds = Math.round((Date.now() - job.created) / 1000);
      this.analytics?.capture('wait ended', { job: job.kind, seconds, tries: job.tries + 1 });
    }
  }

  async #saveEnd(job: Job, end: Partial<Job>) {
    while (true) {
      try {
        this.store.db.update(jobs).set(end).where(isJob(job)).run();
        return;
      } catch (error) {
        this.#logDiskFull(error);
        await sleep(POLL_EVERY);
      }
    }
  }

  async #afterFailure(job: Job, handler: Handler, error: any) {
    const isWaiting = isStorageUnavailable(error) && Date.now() - job.created < DAY;
    const isFinal =
      error?.final ||
      (handler.retryOn && error instanceof AppError && !handler.retryOn.includes(error.code));
    const willRetry = (isWaiting || job.tries + 1 < handler.tries) && !isFinal;
    const message = String(error?.message ?? error);
    this.log.error({ job: job.kind, err: message }, 'job failed');

    await this.#saveEnd(job, {
      state: willRetry ? 'queued' : 'failed',
      runAt: Date.now() + (isWaiting ? MINUTE : retryDelay(job, error)),
      error: message,
      ...(isWaiting && { tries: job.tries }),
    });

    if (!willRetry) {
      this.#reportFailure(job, error);
      handler.dead?.(job.payload, message);
    }
  }

  #reportFailure({ kind }: Job, error: any) {
    if (error instanceof AppError || error?.final || error instanceof Retry) {
      this.analytics?.capture('job failed', { job: kind, code: error.code });
    } else {
      this.analytics?.captureError(error, { job: kind });
    }
  }

  async stop() {
    if (this.#isStopped) {
      return;
    }

    this.#isStopped = true;
    clearTimeout(this.#nextLook);

    for (const timer of this.#timers) {
      clearTimeout(timer);
      clearInterval(timer);
    }

    await Promise.race([Promise.allSettled(this.#running), sleep(WAIT_AT_STOP)]);
    this.#giveBackRunning();
  }

  async waitUntilIdle(ms = MINUTE) {
    const end = Date.now() + ms;

    while (Date.now() < end) {
      if (!this.#hasWork()) {
        return;
      }

      await sleep(30);
    }

    throw new Error('jobs still running');
  }

  #hasWork() {
    const isDue = and(eq(jobs.state, 'queued'), lte(jobs.runAt, Date.now() + 50));

    const found = this.store.db
      .select({ jobs: count() })
      .from(jobs)
      .where(or(eq(jobs.state, 'running'), isDue))
      .get();

    return found!.jobs > 0;
  }
}

const retryDelay = (job: Job, error: unknown) =>
  error instanceof Retry ? error.ms : 15_000 * 4 ** job.tries;
