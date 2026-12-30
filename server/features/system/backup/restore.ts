import { statfs } from 'node:fs/promises';
import { and, eq, inArray, like, or } from 'drizzle-orm';
import pLimit from 'p-limit';
import type * as yauzl from 'yauzl';
import { AppError } from '../../../../domain/app-error.ts';
import type { Look, Settings, WearLog } from '../../../../domain/types.ts';
import type { AppContext } from '../../../context.ts';
import { getCurrentUserId } from '../../../current-user.ts';
import type { Kinds } from '../../../database/schema/index.ts';
import { jobs, seen, undo, wearLog } from '../../../database/schema/index.ts';
import { storeBoard } from '../../../database/store/board.ts';
import type { Store } from '../../../database/store/store.ts';
import { getPersonLimit } from '../../../server-settings.ts';
import { getUserFolder } from '../../../storage/storage.ts';
import { restoreMemories } from '../../assistant/memory.ts';
import { hasColours, requireBodyConsent } from '../../session/body-consent.ts';
import { FORGOTTEN } from '../../shop/finds/lessons.ts';
import { STYLE } from '../../shop/finds/style-from-pictures.ts';
import { addZone } from '../../wardrobe/input.ts';
import { copyBeforeRestore } from './database-copies.ts';
import type { Backup } from './format.ts';
import { createNoSpaceError, MB } from './limits.ts';
import {
  type BackupFiles,
  checkPictures,
  listFiles,
  openZip,
  readData,
  readEntry,
} from './read-zip.ts';
import { KINDS } from './records.ts';

const PICTURES_AT_A_TIME = 4;

interface Restored {
  items: number;
  pictures: number;
  logs: number;
  made: number;
  safety: string;
}

export async function restoreZip(context: AppContext, path: string): Promise<Restored> {
  const zip = await openZip(path);

  try {
    const files = await listFiles(zip);
    const backup = await readData(zip, files.data);
    refuseWithoutConsent(context, backup);
    checkPersonLimit(context, sumBytes(backup.media));
    await checkRoom(context, files.bytes);
    await checkPictures(zip, backup.media, files.pictures);
    const safety = await copyBeforeRestore(context);
    await switchOver(context, zip, backup, files.pictures);

    return {
      items: backup.docs.item.length,
      pictures: backup.media.length,
      logs: backup.log.length,
      made: backup.made,
      safety,
    };
  } finally {
    zip.close();
  }
}

function refuseWithoutConsent({ store }: AppContext, { docs, settings }: Backup) {
  if (docs.bodyphoto.length || docs.tryon.length || hasColours(settings.look as Look)) {
    requireBodyConsent(store);
  }
}

const sumBytes = (rows: Backup['media']) => rows.reduce((sum, { bytes }) => sum + bytes, 0);

function checkPersonLimit({ media }: AppContext, bytes: number) {
  const most = getPersonLimit('storageMb');

  if (most !== null && bytes > Math.max(most * 1e6, media.getUsedBytes())) {
    throw new AppError(
      403,
      'no_room',
      `The pictures in this backup need ${Math.ceil(bytes / 1e6)} MB, and you have ${most} MB. Nothing was changed.`,
    );
  }
}

async function checkRoom({ media: { files } }: AppContext, bytes: number) {
  if (files.kind !== 'disk') {
    return;
  }

  const { bavail, bsize } = await statfs(files.root);
  if (bavail * bsize < bytes * 1.1 + 64 * MB) {
    throw createNoSpaceError();
  }
}

async function switchOver(
  context: AppContext,
  zip: yauzl.ZipFile,
  backup: Backup,
  pictures: BackupFiles['pictures'],
) {
  const { files } = context.media;
  const added: string[] = [];

  try {
    await addPictures(context, zip, backup.media, pictures, added);

    context.store.change(() => {
      refuseWithoutConsent(context, backup);
      replaceEverything(context, backup);
    });
  } catch (error) {
    if (added.length) {
      await files.remove(added).catch(problem => context.log.error(problem));
    }

    throw error;
  }
}

async function addPictures(
  { media }: AppContext,
  zip: yauzl.ZipFile,
  rows: Backup['media'],
  pictures: BackupFiles['pictures'],
  added: string[],
) {
  const stored = await media.files.list(getUserFolder(getCurrentUserId()) + 'media/');
  const bytesOf = new Map(stored.map(file => [file.key, file.bytes]));
  const missing = rows.filter(row => bytesOf.get(media.getKey(row)) !== row.bytes);
  const limit = pLimit(PICTURES_AT_A_TIME);

  const add = async (row: Backup['media'][number]) => {
    const key = media.getKey(row);
    const picture = await readEntry(zip, pictures.get(row.id)!);

    if (!bytesOf.has(key)) {
      added.push(key);
    }

    await media.files.put(key, picture, row.mime);
  };

  const ends = await Promise.allSettled(missing.map(row => limit(add, row)));
  const failed = ends.find(end => end.status === 'rejected');
  if (failed) {
    throw failed.reason;
  }
}

function replaceEverything(context: AppContext, backup: Backup) {
  const { store, media } = context;
  replaceRecords(store, backup.docs);
  replaceSettings(store, backup.settings);
  store.setValue('day', backup.day ?? null);
  store.setValue('again', backup.again ?? null);
  store.setValue('skips', backup.skips ?? null);
  store.setValue('homeAt', backup.homeAt ?? null);
  store.setValue('emptied', backup.emptied ?? null);
  replaceWhatWasLearned(context, backup);

  if (backup.zones) {
    const zoneNow = store.getZones().at(-1)?.zone;
    store.setZones(zoneNow ? addZone(backup.zones, zoneNow, Date.now()) : backup.zones);
  }

  store.setValue('machine', getReadyMachine(backup.machine));
  store.setValue('dryer', getReadyMachine(backup.dryer));
  store.setValue('forecast', null);
  replaceWearLog(store, backup.log);

  for (const row of media.getRows()) {
    media.deleteRow(row.id);
  }

  for (const row of backup.media) {
    media.addRow(row);
  }

  addSeen(store, backup.seen);
  dropWhatWaits(store);
}

function replaceRecords(store: Store, records: Backup['docs']) {
  for (const kind of KINDS) {
    for (const record of store.getAll(kind)) {
      store.delete(kind, record.id);
    }

    for (const record of kind === 'tryon' ? listTryOns(records) : records[kind]) {
      store.save(kind, record as unknown as Kinds[typeof kind]);
    }
  }
}

function listTryOns({ tryon, deal: finds }: Backup['docs']) {
  return tryon.flatMap(({ deal, ...tried }) => {
    if (!deal) {
      return tried;
    }

    const find = finds.find(({ id }) => id === deal);
    if (!find?.image) {
      return [];
    }

    const { item, title, url, size, image } = find;
    return { ...tried, product: { ...item, name: title, url, size, photos: { shop: image } } };
  });
}

function replaceSettings(store: Store, settings: Backup['settings']) {
  const { calendars, ntfy } = store.getValue<Partial<Settings>>('settings') ?? {};

  store.setValue('settings', {
    ...settings,
    calendars: undefined,
    ntfy: undefined,
    onboarded: true,
    ...(calendars && { calendars }),
    ...(ntfy && { ntfy }),
  });
}

function replaceWhatWasLearned(
  context: AppContext,
  { findsStyle, forgotten, board, memories }: Backup,
) {
  if (findsStyle !== undefined) {
    context.store.setValue(STYLE, findsStyle);
  }
  if (forgotten !== undefined) {
    context.store.setValue(FORGOTTEN, forgotten);
  }
  if (board !== undefined) {
    storeBoard(context.store, board && { ...board, reading: undefined });
  }
  if (memories) {
    restoreMemories(context, memories);
  }
}

function getReadyMachine(machine: Backup['machine']) {
  if (!machine) {
    return null;
  }

  const { manual } = machine;

  return {
    ...machine,
    state: 'ready',
    step: undefined,
    error: undefined,
    found: undefined,
    ...(manual && { manual: { ...manual, file: undefined } }),
  };
}

function replaceWearLog(store: Store, log: Backup['log']) {
  store.db.delete(wearLog).where(eq(wearLog.userId, getCurrentUserId())).run();

  for (const entry of log) {
    store.addLog(entry as WearLog);
  }
}

function addSeen({ db }: Store, handled: Backup['seen']) {
  for (const [key, at] of handled) {
    db.insert(seen).values({ userId: getCurrentUserId(), key, at }).onConflictDoNothing().run();
  }
}

function dropWhatWaits({ db }: Store) {
  db.delete(undo).where(eq(undo.userId, getCurrentUserId())).run();
  const isAboutThings = or(like(jobs.kind, 'draft.%'), inArray(jobs.kind, ['flatlay', 'tryon']));

  db.delete(jobs)
    .where(and(eq(jobs.userId, getCurrentUserId()), eq(jobs.state, 'queued'), isAboutThings))
    .run();
}
