import { Readable } from 'node:stream';
import { AppError } from '@komoda/domain/app-error.ts';
import * as yauzl from 'yauzl';
import { getCurrentUserId } from '../../../current-user.ts';
import type { Files } from '../../../storage/files.ts';
import { getUserFolder } from '../../../storage/storage.ts';
import { createNotZipError } from './read-zip.ts';

export const MOST_PARTS = 1000;

const getFolder = (upload = '') => `${getUserFolder(getCurrentUserId())}restore/${upload}`;
const getPartKey = (upload: string, part: number) =>
  `${getFolder(upload)}/${String(part).padStart(4, '0')}`;

export async function keepPart(files: Files, upload: string, part: number, data: Buffer) {
  if (part === 0) {
    await removeParts(files);
  }

  await files.put(getPartKey(upload, part), data);
}

export async function removeParts(files: Files) {
  const left = await files.list(getFolder());
  await files.remove(left.map(file => file.key));
}

interface Part {
  key: string;
  start: number;
  end: number;
}

export async function openParts(
  files: Files,
  upload: string,
  count: number,
): Promise<yauzl.ZipFile> {
  const stored = await files.list(`${getFolder(upload)}/`);
  const bytesOf = new Map(stored.map(file => [file.key, file.bytes]));
  const parts: Part[] = [];
  let total = 0;

  for (let part = 0; part < count; part++) {
    const key = getPartKey(upload, part);
    const bytes = bytesOf.get(key);
    if (!bytes) {
      throw new AppError(400, 'bad_backup', 'The upload was cut off. Nothing was changed.');
    }

    parts.push({ key, start: total, end: total + bytes });
    total += bytes;
  }

  try {
    return await yauzl.fromRandomAccessReaderPromise(new PartsReader(files, parts), total, {
      lazyEntries: true,
      autoClose: false,
      validateEntrySizes: true,
      strictFileNames: true,
    });
  } catch {
    throw createNotZipError();
  }
}

class PartsReader extends yauzl.RandomAccessReader {
  #files: Files;
  #parts: Part[];

  constructor(files: Files, parts: Part[]) {
    super();
    this.#files = files;
    this.#parts = parts;
  }

  _readStreamForRange(start: number, end: number): Readable {
    return Readable.from(this.#read(start, end));
  }

  async *#read(start: number, end: number) {
    for (const part of this.#parts) {
      if (part.end <= start || part.start >= end) {
        continue;
      }

      const opened = await this.#files.open(part.key, {
        from: Math.max(start, part.start) - part.start,
        to: Math.min(end, part.end) - part.start - 1,
      });
      if (!opened) {
        throw new Error('a part of the backup is gone');
      }

      yield* opened.stream;
    }
  }
}
