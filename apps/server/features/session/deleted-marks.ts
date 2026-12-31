import type { Files } from '../../storage/storage.ts';

const DELETED = 'deleted/';

export const rememberDeleted = (files: Files, userId: string) =>
  files.put(DELETED + userId, Buffer.from(new Date().toISOString()), 'text/plain');

export async function getDeleted(files: Files): Promise<string[]> {
  const marks = await files.list(DELETED);
  return marks.map(({ key }) => key.slice(DELETED.length));
}
