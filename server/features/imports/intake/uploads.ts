import { basename } from 'node:path';
import { DAY } from '../../../../domain/time.ts';
import type { AppContext } from '../../../context.ts';
import { createId } from '../../../database/store/id.ts';

export interface Upload {
  name: string;
  path: string;
  type: 'pdf' | 'mail';
}

const getInboxPath = (context: AppContext, upload: Pick<Upload, 'path'>) =>
  context.media.getFileKey('inbox/' + basename(upload.path));

export async function saveUpload(
  context: AppContext,
  data: Buffer,
  name: string,
  type: Upload['type'],
): Promise<Upload> {
  context.media.requireRoom(data.length);
  const upload = { name, path: createId('f') + (type === 'pdf' ? '.pdf' : '.eml'), type };
  await context.media.files.put(getInboxPath(context, upload), data);
  return upload;
}

export const readUpload = (context: AppContext, upload: Upload) =>
  context.media.files.get(getInboxPath(context, upload));

export const deleteUploads = (context: AppContext, uploads: Upload[] = []) =>
  context.media.files.remove(uploads.map(upload => getInboxPath(context, upload)));

export async function deleteUnusedMedia(context: AppContext, now = Date.now()) {
  const old = context.media.getOldRows(now - DAY, ['shop', 'receipt', 'cut']);
  if (!old.length) {
    return;
  }

  const used = context.store.getPictureReferences([], now);

  for (const mediaId of old) {
    if (!used.includes(mediaId)) {
      await context.media.remove(mediaId);
    }
  }
}

export async function deleteOldUploads(context: AppContext, now = Date.now()) {
  const { files } = context.media;
  const all = await files.list(context.media.getFileKey('inbox/'));
  const late = all.filter(one => one.at < now - 2 * DAY).map(one => one.key);
  if (late.length) {
    await files.remove(late);
  }
}
