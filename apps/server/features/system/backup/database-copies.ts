import { createHash } from 'node:crypto';
import { DAY, toDayKey } from '@komoda/domain/time.ts';
import type { AppContext } from '../../../context.ts';
import { getCurrentUserId, OWNER, runAsUser } from '../../../current-user.ts';
import { makeDatabaseFile, readDatabaseFile } from '../../../database/database-file.ts';
import { createId } from '../../../database/store/id.ts';
import type { MediaRow } from '../../../storage/media.ts';

const FOLDER = 'backups/';
const BEFORE_RESTORE = 'before-restore-';
const DAYS_KEPT = 30;
const KEPT_FOR_EACH_PERSON = 2;

export async function copyBeforeRestore(context: AppContext): Promise<string> {
  const { media, store } = context;
  const person = createHash('sha256').update(getCurrentUserId()).digest('hex').slice(0, 8);
  const random = createId().replace(/[-_]/g, 'x').slice(0, 5);
  const theirs = (await getCopies(context)).filter(({ name }) => name.includes(`-${person}-`));

  for (const { name } of theirs.slice(KEPT_FOR_EACH_PERSON - 1)) {
    await removeCopy(context, name);
  }

  const name = `${BEFORE_RESTORE}${toDayKey()}-${person}-${random}.db`;
  await media.files.put(FOLDER + name, await makeDatabaseFile(store.db.$client));
  return name;
}

export async function getCopies({ media }: AppContext) {
  const files = await media.files.list(FOLDER + BEFORE_RESTORE);

  return files
    .map(({ key, bytes, at }) => ({ name: key.slice(FOLDER.length), bytes, at }))
    .sort((a, b) => b.at - a.at);
}

export async function removeOldCopies(context: AppContext, now = Date.now()) {
  for (const { name, at } of await getCopies(context)) {
    if (now - at > DAYS_KEPT * DAY) {
      await removeCopy(context, name);
    }
  }
}

async function removeCopy(context: AppContext, name: string) {
  const gone = new Set(await listGonePictures(context, name));
  const others = gone.size ? await getCopies(context) : [];

  for (const other of others) {
    if (other.name !== name) {
      for (const key of await listGonePictures(context, other.name)) {
        gone.delete(key);
      }
    }
  }

  await context.media.files.remove([...gone, FOLDER + name]);
}

type OwnedRow = MediaRow & { user: string };

async function listGonePictures({ media, log }: AppContext, name: string): Promise<string[]> {
  const file = await media.files.get(FOLDER + name);
  if (!file) {
    return [];
  }

  try {
    const copy = await readDatabaseFile(file);
    const columns = copy.select<{ name: string }>("select name from pragma_table_info('media')");
    const hasUsers = columns.some(column => column.name === 'user_id');
    const user = hasUsers ? 'user_id' : `'${OWNER}'`;
    const rows = copy.select<OwnedRow>(`select ${user} user, id, mime from media`);
    copy.close();

    return rows.flatMap(row =>
      runAsUser(row.user, () => (media.getRow(row.id) ? [] : [media.getKey(row)])),
    );
  } catch (error) {
    log.warn(error, `could not read ${name}`);
    return [];
  }
}
