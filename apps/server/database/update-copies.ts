import { existsSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { DAY } from '@komoda/domain/time.ts';

const BEFORE_UPDATE = 'before-update-';

export const nameUpdateCopy = (at: number) =>
  `${BEFORE_UPDATE}${new Date(at).toISOString().replace(/\W/g, '-')}`;

export const getUpdateCopies = (folder: string) =>
  readdirSync(folder).filter(file => /^before-update-.+\.db$/.test(file));

export function removeOldUpdateCopies(data: string, days: number | null, now: number) {
  if (days === null) {
    return;
  }

  const folder = join(data, 'backups');
  if (!existsSync(folder)) {
    return;
  }

  const oldest = nameUpdateCopy(now - days * DAY);

  for (const name of getUpdateCopies(folder)) {
    if (name < oldest) {
      rmSync(join(folder, name));
    }
  }
}
