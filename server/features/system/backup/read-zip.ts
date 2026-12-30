import type { Readable } from 'node:stream';
import { crc32 } from 'node:zlib';
import sharp from 'sharp';
import * as yauzl from 'yauzl';
import { AppError } from '../../../../domain/app-error.ts';
import { isTracked } from '../../../../domain/clothes/kinds.ts';
import { FILE_ENDINGS } from '../../../storage/media.ts';
import { type Backup, backupFormat } from './format.ts';
import { CSV_FILE, DATA_FILE, LIMITS, MB, PICTURES_FOLDER, README_FILE } from './limits.ts';

const PICTURE_FILE = /^pictures\/(m[\w-]{6,40})\.(jpg|png|webp)$/;
const PACKING_LEFTOVERS = /^__MACOSX\/|(^|\/)\.DS_Store$/;
const MOST_SHRINKING = { picture: 10, text: 200 };
const MOST_PIXELS = 80e6;

const CALLED: Record<string, string> = {
  item: 'clothes',
  plan: 'plans',
  outfit: 'outfits',
  trip: 'trips',
  log: 'wear history',
  media: 'pictures',
  settings: 'settings',
};

const createRefusalError = (reason: string, code = 'bad_backup') =>
  new AppError(400, code, reason + ' Nothing was changed.');

export const createNotZipError = () =>
  createRefusalError('This file isn’t a zip, or the upload was cut off.');

export interface BackupFiles {
  data: yauzl.Entry;
  pictures: Map<string, yauzl.Entry>;
  bytes: number;
}

export async function openZip(path: string): Promise<yauzl.ZipFile> {
  try {
    return await yauzl.openPromise(path, {
      lazyEntries: true,
      autoClose: false,
      validateEntrySizes: true,
      strictFileNames: true,
    });
  } catch {
    throw createNotZipError();
  }
}

export async function readEntry(zip: yauzl.ZipFile, entry: yauzl.Entry): Promise<Buffer> {
  let bytes = 0;
  let checksum = 0;
  const chunks: Buffer[] = [];

  for await (const chunk of (await zip.openReadStreamPromise(entry)) as Readable) {
    bytes += chunk.length;
    checksum = crc32(chunk, checksum);

    if (bytes > entry.uncompressedSize) {
      throw new Error('longer than declared');
    }

    chunks.push(chunk);
  }

  if (bytes !== entry.uncompressedSize || checksum >>> 0 !== entry.crc32 >>> 0) {
    throw createRefusalError(`${entry.fileName} in this backup is damaged.`);
  }

  return Buffer.concat(chunks);
}

async function orRefuse<T>(reason: string, work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    throw error instanceof AppError ? error : createRefusalError(reason);
  }
}

export async function listFiles(zip: yauzl.ZipFile): Promise<BackupFiles> {
  if (zip.entryCount > LIMITS.entries) {
    throw createRefusalError('This zip holds far more files than a Komoda backup does.');
  }

  const entries: yauzl.Entry[] = [];

  await orRefuse('This zip is damaged or was changed by something else.', async () => {
    for await (const entry of zip.eachEntry()) {
      if (!PACKING_LEFTOVERS.test(entry.fileName)) {
        entries.push(entry);
      }
    }
  });

  const folder = getOuterFolder(entries.map(entry => entry.fileName));
  const pictures = new Map<string, yauzl.Entry>();
  let data: yauzl.Entry | undefined;
  let bytes = 0;

  for (const entry of entries) {
    const name = entry.fileName.slice(folder.length);
    if (!name || name === PICTURES_FOLDER) {
      continue;
    }

    const picture = PICTURE_FILE.exec(name)?.[1];
    checkEntry(entry, name, picture !== undefined);
    bytes += entry.uncompressedSize;

    if (bytes > LIMITS.zip) {
      throw createRefusalError('This backup is larger than this server accepts.');
    }

    if (name === DATA_FILE) {
      if (data) {
        throw createRefusalError('This zip holds two sets of data.');
      }

      data = entry;
    } else if (picture) {
      if (pictures.has(picture)) {
        throw createRefusalError('This zip holds the same picture twice.');
      }

      pictures.set(picture, entry);
    }
  }

  if (!data) {
    throw createRefusalError('There is no dresser.json in this zip, so it isn’t a Komoda backup.');
  }

  return { data, pictures, bytes };
}

function getOuterFolder(names: string[]) {
  const folder = /^[^/]+\//.exec(names[0] ?? '')?.[0] ?? '';

  const isAroundEverything =
    folder !== PICTURES_FOLDER && names.every(name => name.startsWith(folder));

  return isAroundEverything ? folder : '';
}

function checkEntry(entry: yauzl.Entry, name: string, isPicture: boolean) {
  const most = isPicture ? LIMITS.picture : getMostBytes(name);
  if (!most) {
    throw createRefusalError('This zip holds files that Komoda didn’t put there.');
  }
  if (entry.isEncrypted()) {
    throw createRefusalError('This zip is locked with a password. Unlock it first.');
  }

  const { uncompressedSize, compressedSize } = entry;
  const shrinking = isPicture ? MOST_SHRINKING.picture : MOST_SHRINKING.text;
  const isMadeToGrow = uncompressedSize > MB && uncompressedSize > compressedSize * shrinking;
  if (uncompressedSize > most || isMadeToGrow) {
    throw createRefusalError('A file in this zip is far too large.');
  }
}

function getMostBytes(name: string): number {
  if (name === DATA_FILE) {
    return LIMITS.json;
  }

  return name === CSV_FILE || name === README_FILE ? LIMITS.csv : 0;
}

interface RawBackup {
  version?: unknown;
  docs?: Record<string, unknown>;
}

export async function readData(zip: yauzl.ZipFile, entry: yauzl.Entry): Promise<Backup> {
  const raw = await orRefuse(
    'The data in this backup can’t be read.',
    async (): Promise<RawBackup | null> =>
      JSON.parse((await readEntry(zip, entry)).toString('utf8')),
  );

  if (typeof raw?.version === 'number' && raw.version > 1) {
    throw createRefusalError(
      'This backup was made by a newer version of Komoda. Update this server first.',
      'newer',
    );
  }

  leaveOutUnkept(raw?.docs);
  const checked = backupFormat.safeParse(raw);

  if (!checked.success) {
    const [first, second] = checked.error.issues[0].path;
    const part = CALLED[String(first === 'docs' ? second : first)] ?? 'data';
    throw createRefusalError(`The ${part} in this backup don’t look right.`);
  }

  return checked.data;
}

function leaveOutUnkept(records: RawBackup['docs']) {
  if (!records || typeof records !== 'object') {
    return;
  }

  for (const kind of ['item', 'draft', 'deal']) {
    const list = records[kind];
    if (Array.isArray(list)) {
      records[kind] = list.filter(record => isTracked(kind === 'item' ? record : record?.item));
    }
  }
}

export async function checkPictures(
  zip: yauzl.ZipFile,
  media: Backup['media'],
  pictures: BackupFiles['pictures'],
) {
  const checked = new Set<string>();

  for (const row of media) {
    const entry = pictures.get(row.id);

    const isTheRightOne =
      entry &&
      !checked.has(row.id) &&
      entry.fileName.endsWith('.' + FILE_ENDINGS[row.mime]) &&
      entry.uncompressedSize === row.bytes;

    if (!isTheRightOne) {
      throw createRefusalError('A picture in this backup is missing or was replaced.');
    }

    checked.add(row.id);
    const reason = 'A picture in this backup is damaged.';
    const mime = await orRefuse(reason, async () => getMime(await readEntry(zip, entry)));
    if (mime !== row.mime) {
      throw createRefusalError(reason);
    }
  }

  if (pictures.size !== checked.size) {
    throw createRefusalError('This zip holds pictures that its data doesn’t mention.');
  }
}

const getMime = async (picture: Buffer) => {
  const { format } = await sharp(picture, { limitInputPixels: MOST_PIXELS }).metadata();
  return `image/${format}`;
};
