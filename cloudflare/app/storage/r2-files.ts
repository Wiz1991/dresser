import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { Readable } from 'node:stream';
import {
  type Content,
  checkKey,
  type Files,
  getContentType,
  type Span,
} from '../../../server/storage/storage.ts';
import { filesInDatabase } from './files-in-database.ts';

let bucket: R2Bucket | undefined;

export const setBucket = (opened?: R2Bucket) => {
  bucket = opened;
};

const toStored = (found: R2Object) => ({
  key: found.key,
  bytes: found.size,
  at: found.uploaded.getTime(),
  sum: found.checksums.md5 && Buffer.from(found.checksums.md5).toString('hex'),
});

const files: Files = {
  kind: 'bucket',
  name: 'R2',

  async put(key: string, content: Content, type = getContentType(key)) {
    const data = Buffer.isBuffer(content) ? content : await readFile(content.file);
    await bucket!.put(checkKey(key), data, { httpMetadata: { contentType: type } });
    return { bytes: data.length, sum: createHash('md5').update(data).digest('hex') };
  },

  async get(key) {
    const found = await bucket!.get(checkKey(key));
    return found && Buffer.from(await found.arrayBuffer());
  },

  async open(key, span?: Span) {
    const range = span && { offset: span.from, length: span.to - span.from + 1 };
    const found = await bucket!.get(checkKey(key), { range });
    return found && { stream: Readable.fromWeb(found.body as any), bytes: found.size };
  },

  async head(key) {
    const found = await bucket!.head(checkKey(key));
    return found && toStored(found);
  },

  async remove(keys) {
    for (let at = 0; at < keys.length; at += 1000) {
      await bucket!.delete(keys.slice(at, at + 1000));
    }
  },

  async list(prefix) {
    const all = [];
    let cursor: string | undefined;

    do {
      const page = await bucket!.list({ prefix, cursor });
      all.push(...page.objects.map(toStored));
      cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);

    return all;
  },

  async copy(from, to) {
    const found = await bucket!.get(checkKey(from));

    if (found) {
      await bucket!.put(checkKey(to), await found.arrayBuffer(), found);
    }
  },
};

export const readBucketSettings = (): Files => (bucket ? files : filesInDatabase);
