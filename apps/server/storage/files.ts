import { env } from 'cloudflare:workers';
import { Readable } from 'node:stream';
import {
  checkKey,
  getContentType,
  type Span,
  StorageUnavailable,
  type StoredFile,
} from './storage.ts';

const MOST_DELETED_AT_ONCE = 1000;

const toStored = ({ key, size, uploaded }: R2Object): StoredFile => ({
  key,
  bytes: size,
  at: uploaded.getTime(),
});

async function ask<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    throw new StorageUnavailable('The pictures can’t be reached. Try again later.', String(error));
  }
}

export class Files {
  #bucket: R2Bucket;

  constructor(bucket: R2Bucket) {
    this.#bucket = bucket;
  }

  async put(key: string, content: Buffer, type = getContentType(key)) {
    checkKey(key);
    const options = { httpMetadata: { contentType: type } };
    await ask(() => this.#bucket.put(key, content, options));
  }

  async get(key: string): Promise<Buffer | null> {
    checkKey(key);

    return ask(async () => {
      const found = await this.#bucket.get(key);
      return found && Buffer.from(await found.arrayBuffer());
    });
  }

  async open(key: string, span?: Span): Promise<{ stream: Readable; bytes: number } | null> {
    checkKey(key);
    const range = span && { offset: span.from, length: span.to - span.from + 1 };
    const found = await ask(() => this.#bucket.get(key, { range }));
    return found && { stream: Readable.fromWeb(found.body as any), bytes: found.size };
  }

  async head(key: string): Promise<StoredFile | null> {
    checkKey(key);
    const found = await ask(() => this.#bucket.head(key));
    return found && toStored(found);
  }

  async list(prefix: string): Promise<StoredFile[]> {
    const all: StoredFile[] = [];
    let cursor: string | undefined;

    do {
      const page = await ask(() => this.#bucket.list({ prefix, cursor }));
      all.push(...page.objects.map(toStored));
      cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);

    return all;
  }

  async copy(from: string, to: string) {
    const content = await this.get(from);

    if (content) {
      await this.put(to, content);
    }
  }

  async remove(keys: string[]) {
    for (let at = 0; at < keys.length; at += MOST_DELETED_AT_ONCE) {
      const some = keys.slice(at, at + MOST_DELETED_AT_ONCE);
      await ask(() => this.#bucket.delete(some));
    }
  }

  async removeFolder(folder: string) {
    const files = await this.list(folder);
    await this.remove(files.map(({ key }) => key));
  }
}

export const openFiles = () => new Files(env.PICTURES);
