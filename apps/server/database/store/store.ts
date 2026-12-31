import { AppError } from '@komoda/domain/app-error.ts';
import { createChangeId } from '@komoda/domain/day/change-id.ts';
import { isLater } from '@komoda/domain/day/pieces.ts';
import type { Changed, Machine, Settings, State, ZoneChange } from '@komoda/domain/types.ts';
import { type Programme } from '@komoda/domain/types.ts';
import { and, eq, gt, inArray, lt, notLike, sql } from 'drizzle-orm';
import { getCurrentUserId, PerUser } from '../../current-user.ts';
import { type Db } from '../db.ts';
import {
  type AnyTable,
  jobs,
  type Kind,
  type Kinds,
  seen,
  TABLES,
  undo,
  values,
  wearLog,
} from '../schema/index.ts';
import { getSentChange, getUndoToken, isChangeKey } from '../sent-change.ts';
import { DEFAULT_SETTINGS } from './default-settings.ts';
import { createId } from './id.ts';
import { type Before, Records } from './records.ts';
import { buildState } from './state.ts';
import { WALL_PHOTOS } from './tablet-view.ts';

const UNDO_COUNTS_FOR = 11 * 60_000;

function mentionsIn(db: Db, exceptJobs: string[], now: number) {
  const user = getCurrentUserId();

  const things = Object.values(TABLES).map(each => {
    const table = each as AnyTable;
    return db.select().from(table).where(eq(table.userId, user)).all();
  });

  const daysWorn = db.select().from(wearLog).where(eq(wearLog.userId, user)).all();

  const openJobs = db
    .select()
    .from(jobs)
    .where(and(eq(jobs.userId, user), inArray(jobs.state, ['queued', 'running'])))
    .all()
    .filter(job => !exceptJobs.includes(job.kind));

  const singleValues = db
    .select({ text: values.value })
    .from(values)
    .where(and(eq(values.userId, user), notLike(values.key, 'secret:%')))
    .all();

  const undoable = db
    .select({ text: undo.data })
    .from(undo)
    .where(and(eq(undo.userId, user), gt(undo.at, now - UNDO_COUNTS_FOR)))
    .all();

  return (
    JSON.stringify([...things, daysWorn, openJobs]) + joinTexts(singleValues) + joinTexts(undoable)
  );
}

export interface BroughtBack {
  kind: string;
  id: string;
}

const listBroughtBack = ({ docs }: Before): BroughtBack[] =>
  docs.filter(([, , was]) => was !== null).map(([kind, id]) => ({ kind, id }));

const joinTexts = (rows: { text: string }[]) => rows.map(row => row.text).join();

const WASHER_DRYER_SHARE = 0.6;
const GENTLE_SHARE = 0.5;

const getDryingProgrammes = (machines: {
  dryer: Machine | null;
  washer: Machine | null;
}): Programme[] => [
  ...getProgrammes(machines.dryer, 'dryer', 1),
  ...getProgrammes(machines.washer, 'machine', WASHER_DRYER_SHARE),
];

function getProgrammes(machine: Machine | null, prefix: string, driesShare: number): Programme[] {
  const most = machine?.dryKg ?? (machine?.kg && machine.kg * driesShare);
  const drying = (machine?.programmes ?? []).filter(programme => programme.use === 'dry');

  return drying.map(programme => {
    const share = programme.action === 'normal' ? 1 : GENTLE_SHARE;
    const load = programme.kg ?? (most && most * share);

    return {
      ...programme,
      id: `${prefix}:${programme.id}`,
      ...(load && { kg: toTenths(Math.min(load, machine?.dryKg ?? load)) }),
    };
  });
}

const toTenths = (kg: number) => Math.round(kg * 10) / 10;

const UNDO_FOR = 10 * 60_000;

type StoredSettings = Partial<Settings> & { washDay?: number };

const hasAnything = (before: Before) =>
  before.docs.length > 0 || before.kv.length > 0 || before.log.length > 0;

const isHandled = (key: string) => and(eq(seen.userId, getCurrentUserId()), eq(seen.key, key));

const TRACKED_FIELDS: Partial<Record<Kind, string[]>> = {
  item: ['status'],
  plan: ['title', 'occ', 'at', 'place', 'ids', 'skip', 'hidden'],
  outfit: ['name', 'ids'],
  trip: ['place', 'from', 'days', 'acts', 'swaps', 'laundry', 'state'],
};

const getEditKey = (kind: Kind, id: string, field: string) => `edited:${kind}:${id}:${field}`;

const listTouched = ({ docs, kv: keyValues, log }: Before) => [
  ...docs.map(([kind, id]) => `${kind}:${id}`),
  ...keyValues.map(([key]) => `value:${key}`),
  ...log.map(([id]) => `log:${id}`),
];

const prepareNoteEdit = (db: Db) =>
  db
    .insert(seen)
    .values({
      userId: sql.placeholder('userId'),
      key: sql.placeholder('key'),
      at: sql.placeholder('at'),
    })
    .onConflictDoUpdate({ target: [seen.userId, seen.key], set: { at: sql`excluded.at` } })
    .prepare();

export class Store extends Records {
  #isInTransaction = false;
  #zones = new PerUser(() => this.getValue<ZoneChange[]>('zones') ?? []);
  #wall = new PerUser(() => ({ rev: -1, pictures: new Set<string>() }));
  #noteEdit = prepareNoteEdit(this.db);

  getZones(): ZoneChange[] {
    return this.#zones.value;
  }

  setZones(zones: ZoneChange[]) {
    this.setValue('zones', zones);
    this.#zones.value = zones;
  }

  getSettings(): Settings {
    const { washDay, dries: _stored, ...stored } = this.getValue<StoredSettings>('settings') ?? {};

    const programmes = getDryingProgrammes({
      dryer: this.getValue<Machine>('dryer'),
      washer: this.getValue<Machine>('machine'),
    });

    const dryer = stored.dryer ?? programmes.length > 0;
    const oneWashDay = washDay === undefined || washDay === null ? [] : [washDay];

    return {
      ...DEFAULT_SETTINGS,
      ...stored,
      washDays: stored.washDays ?? oneWashDay,
      dryer,
      ...(dryer && programmes.length > 0 && { dries: programmes }),
    };
  }

  setSettings(changes: Partial<Settings>) {
    const { dries: _workedOut, ...settings } = {
      ...this.getValue<StoredSettings>('settings'),
      ...changes,
    };

    if (changes.washDays) {
      delete settings.washDay;
    }

    this.setValue('settings', settings);
  }

  markHandled(key: string) {
    const added = this.db
      .insert(seen)
      .values({ userId: getCurrentUserId(), key, at: Date.now() })
      .onConflictDoNothing()
      .returning({ key: seen.key })
      .all();

    return added.length > 0;
  }

  isHandled(key: string) {
    return !!this.db.select({ at: seen.at }).from(seen).where(isHandled(key)).get();
  }

  clearHandled(key: string) {
    this.db.delete(seen).where(isHandled(key)).run();
  }

  save<K extends Kind>(kind: K, thing: Kinds[K]) {
    this.#noteEdits(kind, thing);
    return super.save(kind, thing);
  }

  #noteEdits<K extends Kind>(kind: K, thing: Kinds[K]) {
    const fields = TRACKED_FIELDS[kind];
    const before = fields && (this.get(kind, thing.id) as Record<string, unknown> | undefined);
    if (!before) {
      return;
    }

    const at = this.now();
    const after = thing as unknown as Record<string, unknown>;

    for (const field of fields) {
      if (JSON.stringify(before[field]) !== JSON.stringify(after[field])) {
        const key = getEditKey(kind, thing.id, field);
        this.#noteEdit.run({ userId: getCurrentUserId(), key, at });
      }
    }
  }

  isOvertaken(kind: Kind, id: string, field: string) {
    const key = getEditKey(kind, id, field);
    const edited = this.db.select({ at: seen.at }).from(seen).where(isHandled(key)).get();
    return !!edited && isLater(edited.at, this.now());
  }

  withoutOvertaken<T extends object>(kind: Kind, id: string, patch: T): T {
    const current = Object.entries(patch).filter(([field]) => !this.isOvertaken(kind, id, field));
    return Object.fromEntries(current) as T;
  }

  getRevision() {
    return this.getValue<number>('rev') ?? 0;
  }

  #raiseRev() {
    this.db
      .insert(values)
      .values({ userId: getCurrentUserId(), key: 'rev', value: '1' })
      .onConflictDoUpdate({
        target: [values.userId, values.key],
        set: { value: sql`cast(cast(${values.value} as integer) + 1 as text)` },
      })
      .run();
  }

  now() {
    return Date.now() - (getSentChange()?.ago ?? 0);
  }

  newId(prefix: string) {
    const change = getSentChange();
    return change ? createChangeId(prefix, change.key, change.ids++) : createId(prefix);
  }

  #isRepeated() {
    const change = getSentChange();
    if (!change || change.isKnown) {
      return false;
    }

    change.isKnown = true;
    return !this.markHandled(`change:${change.key}`);
  }

  transaction<T>(work: () => T): T {
    const wasInTransaction = this.#isInTransaction;
    this.#isInTransaction = true;

    try {
      return this.db.$client.transactionSync(work);
    } finally {
      this.#isInTransaction = wasInTransaction;
    }
  }

  change<T>(work: () => T, label?: string): Changed<T> {
    if (this.#isInTransaction) {
      return { ok: true, rev: this.getRevision(), data: work() };
    }

    let undoToken: string | undefined;
    this.before = null;
    this.touched = false;

    if (label) {
      this.rememberFromHere();
    }

    try {
      const data = this.transaction(() => {
        if (this.#isRepeated()) {
          undoToken = this.#findUndoOf(getSentChange()!.key);
          return undefined;
        }

        const result = work();
        const before = this.before;
        this.before = null;

        if (label && before && hasAnything(before)) {
          undoToken = this.#keepForUndo(before, label);
        }
        if (this.touched) {
          this.#raiseRev();
        }

        return result;
      });

      if (this.touched) {
        this.emit('change', { user: getCurrentUserId(), rev: this.getRevision() });
      }

      return { ok: true, rev: this.getRevision(), undo: undoToken, data };
    } catch (error) {
      this.#zones.forget();
      throw error;
    } finally {
      this.before = null;
    }
  }

  #keepForUndo(before: Before, label: string) {
    const sent = getSentChange();
    const token = sent && !sent.hasUndo ? getUndoToken(sent.key) : createId('u');

    if (sent) {
      sent.hasUndo = true;
    }

    this.db
      .delete(undo)
      .where(lt(undo.at, Date.now() - UNDO_FOR))
      .run();

    this.db
      .insert(undo)
      .values({
        token,
        userId: getCurrentUserId(),
        at: Date.now(),
        label,
        data: JSON.stringify({ ...before, kv: this.#listChangedValues(before) }),
      })
      .run();

    return token;
  }

  #listChangedValues({ kv: keyValues }: Before) {
    return keyValues.filter(([key, was]) => {
      const value = this.getValue(key);
      return was !== (value === null ? null : JSON.stringify(value));
    });
  }

  notifyScreens() {
    this.change(() => {
      this.touched = true;
    });
  }

  #findUndoOf(key: string) {
    const token = getUndoToken(key);
    const isThisOne = and(eq(undo.token, token), eq(undo.userId, getCurrentUserId()));
    return this.db.select({ token: undo.token }).from(undo).where(isThisOne).get()?.token;
  }

  undoSentChange(key: string) {
    if (!isChangeKey(key)) {
      throw new AppError(404, 'missing', 'This change no longer exists.');
    }

    return this.change(() => {
      if (!this.markHandled(`change:${key}`)) {
        this.undo(getUndoToken(key));
      }
    });
  }

  undo(token: string) {
    const isThisOne = and(eq(undo.token, token), eq(undo.userId, getCurrentUserId()));

    const stored = this.db
      .select({ data: undo.data })
      .from(undo)
      .where(and(isThisOne, gt(undo.at, Date.now() - UNDO_FOR)))
      .get();
    if (!stored) {
      throw new AppError(410, 'too_late', 'This can’t be undone any more.');
    }

    const before: Before = JSON.parse(stored.data);
    if (this.#isChangedSince(token, before)) {
      throw new AppError(409, 'changed_since', 'Not undone. It has been changed again since.');
    }

    const undone = this.change(() => {
      this.#bringBack(before);
      this.db.delete(undo).where(isThisOne).run();
    });

    this.emit('undone', listBroughtBack(before));
    return undone;
  }

  #isChangedSince(token: string, before: Before) {
    const order = sql`rowid`;
    const row = this.db.select({ order }).from(undo).where(eq(undo.token, token));

    const newer = this.db
      .select({ data: undo.data })
      .from(undo)
      .where(and(eq(undo.userId, getCurrentUserId()), gt(order, row)))
      .all();

    const touched = new Set(listTouched(before));
    return newer.some(({ data }) => listTouched(JSON.parse(data)).some(name => touched.has(name)));
  }

  #bringBack(before: Before) {
    for (const [kind, id, was] of before.docs) {
      if (was === null) {
        this.delete(kind, id);
      } else {
        this.save(kind, JSON.parse(was));
      }
    }

    for (const [key, was] of before.kv) {
      this.setValue(key, was === null ? null : JSON.parse(was));
    }

    for (const [id, was] of before.log) {
      if (was === null) {
        this.deleteLog(id);
      } else {
        this.addLog(JSON.parse(was));
      }
    }
  }

  getState(role: State['role'] = 'owner'): State {
    return buildState(this, role);
  }

  getPictureReferences(except: string[] = [], now = Date.now()) {
    return mentionsIn(this.db, except, now);
  }

  isVisibleOnTablet(picture: string) {
    const rev = this.getRevision();
    if (this.#wall.value.rev !== rev) {
      this.#wall.value = { rev, pictures: this.#wallPictures() };
    }

    return this.#wall.value.pictures.has(picture);
  }

  #wallPictures() {
    const pictures = this.getAll('item').flatMap(item => {
      const photos = (item.photos ?? {}) as Record<string, unknown>;
      return WALL_PHOTOS.map(name => photos[name]);
    });

    return new Set(pictures.filter(picture => typeof picture === 'string'));
  }
}
