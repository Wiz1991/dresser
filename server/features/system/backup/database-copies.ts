// Copies of the database, of everybody together: for the one who runs the server.

import { createWriteStream } from 'node:fs';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import Database from 'better-sqlite3';
import { DAY, toDayKey } from '../../../../domain/time.ts';
import type { AppContext } from '../../../context.ts';
import { OWNER, runAsUser } from '../../../current-user.ts';
import { isCopy } from '../../../storage/find-misplaced.ts';
import type { MediaRow } from '../../../storage/media.ts';
import { getFreeSpace, getTempFolder } from '../../../storage/temp-folder.ts';
import { MB, noSpace } from './common.ts';

const FOLDER = 'backups/';
const NIGHTLY = 'dresser-';
const BEFORE_RESTORE = 'before-restore-';
const NIGHTS_KEPT = 7;
const DAYS_KEPT_AFTER_RESTORE = 30;
const EARLIEST_HOUR = 3;

export async function copyDatabase({ store, media }: AppContext, name: string): Promise<string> {
  const database = store.db.$client;
  const pages = database.pragma('page_count', { simple: true }) as number;
  const pageSize = database.pragma('page_size', { simple: true }) as number;
  if ((await getFreeSpace()) < pages * pageSize * 1.1 + 16 * MB) {
    throw noSpace();
  }
  await getTempFolder(async dir => {
    const file = join(dir, name);
    database.prepare('vacuum into ?').run(file);
    await media.files.put(FOLDER + name, { file });
  });
  return name;
}

/** The newest first. */
export async function copies({ media }: AppContext) {
  const files = await media.files.list(FOLDER);
  return files
    .map(({ key, bytes, at }) => ({ name: key.slice(FOLDER.length), bytes, at }))
    .filter(copy => isCopy(copy.name))
    .sort((a, b) => b.at - a.at);
}

export const openCopy = ({ media }: AppContext, name: string) =>
  isCopy(name) ? media.files.open(FOLDER + name) : null;

/** Once a night after three, or straight away when there is no copy yet. Keeps seven, and copies from before a restore for 30 days. */
export async function nightly(context: AppContext, now = Date.now()) {
  const existing = await copies(context);
  const names = existing.map(copy => copy.name).filter(name => name.startsWith(NIGHTLY));
  const tonight = `${NIGHTLY}${toDayKey(now)}.db`;
  const isTime = new Date(now).getHours() >= EARLIEST_HOUR || !names.length;
  if (isTime && !names.includes(tonight)) {
    await copyDatabase(context, tonight);
    names.push(tonight);
  }
  // the date is in the name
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

/** Pictures that only this copy still knew about go with it. */
async function removeCopyFromBeforeRestore(context: AppContext, name: string) {
  const { files } = context.media;
  await getTempFolder(async dir => {
    const copy = await openCopy(context, name);
    if (copy) {
      const path = join(dir, name);
      await pipeline(copy.stream, createWriteStream(path));
      const gone = picturesOnlyIn(context, path);
      if (gone.length) {
        await files.remove(gone);
      }
    }
    await files.remove([FOLDER + name]);
  });
}

function picturesOnlyIn({ media }: AppContext, path: string): string[] {
  const database = new Database(path, { readonly: true });
  try {
    const columns = database.pragma('table_info(media)') as { name: string }[];
    // before there were several people, everything belonged to the owner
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
