// Uploaded PDFs and emails wait in the inbox folder until their job has read them. Pictures nobody uses any more are cleared here too.

import { basename } from 'node:path';
import { DAY } from '../../../../domain/time.ts';
import type { AppContext } from '../../../context.ts';
import { createId } from '../../../database/store/id.ts';

export interface Upload {
  name: string;
  /** its name in the inbox. Earlier versions wrote a whole path there, so only the end of it counts. */
  path: string;
  type: 'pdf' | 'mail';
}
const inboxPath = (context: AppContext, upload: Pick<Upload, 'path'>) =>
  context.media.getFileKey('inbox/' + basename(upload.path));

export async function saveUpload(
  context: AppContext,
  data: Buffer,
  name: string,
  type: Upload['type'],
): Promise<Upload> {
  const upload = { name, path: createId('f') + (type === 'pdf' ? '.pdf' : '.eml'), type };
  await context.media.files.put(inboxPath(context, upload), data);
  return upload;
}

export const readUpload = (context: AppContext, upload: Upload) =>
  context.media.files.get(inboxPath(context, upload));

export const deleteUploads = (context: AppContext, uploads: Upload[] = []) =>
  context.media.files.remove(uploads.map(upload => inboxPath(context, upload)));

/** Shop, receipt and cut-out pictures that no draft, garment, deal or undo step points to any more. */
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

/** Uploads whose job was taken back. A job that still wants one gives up after a day. */
export async function deleteOldUploads(context: AppContext, now = Date.now()) {
  const { files } = context.media;
  const all = await files.list(context.media.getFileKey('inbox/'));
  const late = all.filter(one => one.at < now - 2 * DAY).map(one => one.key);
  if (late.length) {
    await files.remove(late);
  }
}
