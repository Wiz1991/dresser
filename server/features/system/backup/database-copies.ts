import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import Database from 'better-sqlite3';
import { DAY, toDayKey } from '../../../../domain/time.ts';
import type { AppContext } from '../../../context.ts';
import { getCurrentUserId, OWNER, runAsUser } from '../../../current-user.ts';
import { createId } from '../../../database/store/id.ts';
import { removeOldUpdateCopies } from '../../../database/update-copies.ts';
import { getUpdateCopyDays, hasNightlyCopies } from '../../../server-settings.ts';
import { isCopy } from '../../../storage/find-misplaced.ts';
import type { MediaRow } from '../../../storage/media.ts';
import { getFreeSpace, getTempFolder } from '../../../storage/temp-folder.ts';
import { createNoSpaceError, MB } from './limits.ts';

const FOLDER = 'backups/';
const NIGHTLY = 'dresser-';
const BEFORE_RESTORE = 'before-restore-';
const NIGHTS_KEPT = 7;
const DAYS_KEPT_AFTER_RESTORE = 30;
const KEPT_FOR_EACH_PERSON = 2;
const EARLIEST_HOUR = 3;

export async function copyDatabase({ store, media }: AppContext, name: string): Promise<string> {
  const database = store.db.$client;
  const pages = database.pragma('page_count', { simple: true }) as number;
  const pageSize = database.pragma('page_size', { simple: true }) as number;
  if ((await getFreeSpace()) < pages * pageSize * 1.1 + 16 * MB) {
    throw createNoSpaceError();
  }

  await getTempFolder(async dir => {
    const file = join(dir, name);
    database.prepare('vacuum into ?').run(file);
    await media.files.put(FOLDER + name, { file });
  });

  return name;
}

export async function copyBeforeRestore(context: AppContext) {
  const person = createHash('sha256').update(getCurrentUserId()).digest('hex').slice(0, 8);
  const random = createId().replace(/[-_]/g, 'x').slice(0, 5);
  const isTheirs = (name: string) =>
    name.startsWith(BEFORE_RESTORE) && name.includes(`-${person}-`);

  const theirs = (await getCopies(context)).filter(copy => isTheirs(copy.name));

  for (const { name } of theirs.slice(KEPT_FOR_EACH_PERSON - 1)) {
    await removeCopyFromBeforeRestore(context, name);
  }

  return copyDatabase(context, `${BEFORE_RESTORE}${toDayKey()}-${person}-${random}.db`);
}

export async function getCopies({ media }: AppContext) {
  const files = await media.files.list(FOLDER);

  return files
    .map(({ key, bytes, at }) => ({ name: key.slice(FOLDER.length), bytes, at }))
    .filter(copy => isCopy(copy.name))
    .sort((a, b) => b.at - a.at);
}

export const openCopy = ({ media }: AppContext, name: string) =>
  isCopy(name) ? media.files.open(FOLDER + name) : null;

export async function nightly(context: AppContext, now = Date.now()) {
  removeOldUpdateCopies(context.dir, getUpdateCopyDays(), now);

  const existing = await getCopies(context);
  const names = existing.map(copy => copy.name).filter(name => name.startsWith(NIGHTLY));
  const tonight = `${NIGHTLY}${toDayKey(now)}.db`;
  const isTime = hasNightlyCopies() && (new Date(now).getHours() >= EARLIEST_HOUR || !names.length);

  if (isTime && !names.includes(tonight)) {
    await copyDatabase(context, tonight);
    names.push(tonight);
  }

  const tooOld = names.sort((a, b) => b.localeCompare(a)).slice(NIGHTS_KEPT);
  if (tooOld.length) {
    await context.media.files.remove(tooOld.map(name => FOLDER + name));
  }

  for (const { name, at } of existing) {
    if (name.startsWith(BEFORE_RESTORE) && now - at > DAYS_KEPT_AFTER_RESTORE * DAY) {
      await removeCopyFromBeforeRestore(context, name);
    }
  }
}

async function removeCopyFromBeforeRestore(context: AppContext, name: string) {
  const gone = new Set(await listGonePictures(context, name));
  const others = gone.size ? await getCopies(context) : [];

  for (const other of others) {
    if (other.name.startsWith(BEFORE_RESTORE) && other.name !== name) {
      for (const key of await listGonePictures(context, other.name)) {
        gone.delete(key);
      }
    }
  }

  await context.media.files.remove([...gone, FOLDER + name]);
}

async function listGonePictures(context: AppContext, name: string): Promise<string[]> {
  const copy = await openCopy(context, name);
  if (!copy) {
    return [];
  }

  return getTempFolder(async dir => {
    const path = join(dir, name);
    await pipeline(copy.stream, createWriteStream(path));

    try {
      return getPicturesOnlyIn(context, path);
    } catch (error) {
      context.log.warn(error, `could not read ${name}`);
      return [];
    }
  });
}

function getPicturesOnlyIn({ media }: AppContext, path: string): string[] {
  const database = new Database(path, { readonly: true });

  try {
    const columns = database.pragma('table_info(media)') as { name: string }[];
    const user = columns.some(column => column.name === 'user_id') ? 'user_id' : `'${OWNER}'`;
    const rows = database.prepare(`select ${user} user, id, mime from media`).all() as (MediaRow & {
      user: string;
    })[];

    return rows.flatMap(row =>
      runAsUser(row.user, () => (media.getRow(row.id) ? [] : [media.getKey(row)])),
    );
  } finally {
    database.close();
  }
}
