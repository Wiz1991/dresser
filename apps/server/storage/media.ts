import { AppError } from '@komoda/domain/app-error.ts';
import { and, eq, inArray, lt, sum } from 'drizzle-orm';
import { LRUCache } from 'lru-cache';
import pLimit from 'p-limit';
import sharp from 'sharp';
import { getCurrentUserId } from '../current-user.ts';
import { media } from '../database/schema/index.ts';
import { createId } from '../database/store/id.ts';
import type { Store } from '../database/store/store.ts';
import { getStorageLimit } from '../features/session/plan.ts';
import { type MovingStorage } from './move-to-bucket.ts';
import { type PreparedPicture, preparePicture } from './prepare-picture.ts';
import type { Served } from './serve.ts';
import { getUserFolder, isStorageUnavailable } from './storage.ts';

sharp.cache({ memory: 64 });
sharp.concurrency(2);

export interface MediaRow {
  id: string;
  kind: string;
  mime: string;
  w: number;
  h: number;
  bytes: number;
  created: number;
}

export const FILE_ENDINGS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

const WIDTHS = [160, 320, 480, 640, 960, 1280, 1920];
const LOOKS = ['tile', 'alone'] as const;
const MADE_FROM_OTHERS = ['cut', 'flat', 'raw', 'tryon'];
export const isMadeFromOthers = (kind: string) => MADE_FROM_OTHERS.includes(kind);

type PictureLook = (typeof LOOKS)[number];
const MAX_SIDE = 4000;
const TRY_AGAIN_AFTER = 10_000;
const MB = 2 ** 20;

type Resize = (original: Buffer, width: number) => Promise<Buffer>;

const makeSmaller: Resize = (original, width) =>
  sharp(original).resize({ width }).webp({ quality: 84 }).toBuffer();

const COLUMNS = {
  id: media.id,
  kind: media.kind,
  mime: media.mime,
  w: media.w,
  h: media.h,
  bytes: media.bytes,
  created: media.created,
};

const isGone = () => new AppError(404, 'not_found', 'This picture no longer exists.');
const ignore = () => {};

function getPictureCache() {
  const maxSize = Math.floor((Number(process.env.DRESSER_PICTURE_CACHE_MB || 64) || 0) * MB);

  return new LRUCache<string, Buffer>({
    maxSize: Math.max(1, maxSize),
    maxEntrySize: Math.max(1, Math.floor(maxSize / 8)),
    sizeCalculation: picture => picture.length,
  });
}

export class Media {
  store: Store;
  files: MovingStorage;
  #cache = getPictureCache();
  #making = new Map<string, Promise<Buffer>>();
  #storing = new Map<string, Promise<void>>();
  #aFewAtOnce = pLimit(8);

  constructor(store: Store, files: MovingStorage) {
    this.store = store;
    this.files = files;
  }

  getRow(id: string): MediaRow | undefined {
    return this.store.db
      .select(COLUMNS)
      .from(media)
      .where(and(eq(media.userId, getCurrentUserId()), eq(media.id, id)))
      .get();
  }

  getRows(): MediaRow[] {
    return this.store.db
      .select(COLUMNS)
      .from(media)
      .where(eq(media.userId, getCurrentUserId()))
      .all();
  }

  getUsedBytes(): number {
    const row = this.store.db
      .select({ bytes: sum(media.bytes).mapWith(Number) })
      .from(media)
      .where(eq(media.userId, getCurrentUserId()))
      .get();

    return row?.bytes ?? 0;
  }

  requireRoom(more = 0) {
    const most = getStorageLimit(this.store);

    if (most !== null && this.getUsedBytes() + more > most * 1e6) {
      throw new AppError(
        403,
        'no_room',
        most
          ? `Your ${most} MB for pictures is full. Delete some clothes or pictures and try again after 15 minutes.`
          : 'Pictures aren’t part of your account.',
      );
    }
  }

  getOldRows(before: number, kinds?: string[]) {
    return this.store.db
      .select({ id: media.id })
      .from(media)
      .where(
        and(
          eq(media.userId, getCurrentUserId()),
          lt(media.created, before),
          kinds ? inArray(media.kind, kinds) : undefined,
        ),
      )
      .all()
      .map(row => row.id);
  }

  addRow(row: MediaRow) {
    this.store.db
      .insert(media)
      .values({ ...row, userId: getCurrentUserId() })
      .run();
  }

  deleteRow(id: string) {
    this.store.db
      .delete(media)
      .where(and(eq(media.userId, getCurrentUserId()), eq(media.id, id)))
      .run();
  }

  getKey(row: Pick<MediaRow, 'id' | 'mime'>) {
    return `${getUserFolder(getCurrentUserId())}media/${row.id}.${FILE_ENDINGS[row.mime]}`;
  }

  #sizeKey(id: string, width: number, look = '') {
    return `${getUserFolder(getCurrentUserId())}sized/${id}-${look}${width}.webp`;
  }

  getFileKey(name: string) {
    return `${getUserFolder(getCurrentUserId())}files/${name}`;
  }

  async save(
    input: Buffer,
    kind: string,
    options: { max?: number; wait?: number } = {},
  ): Promise<MediaRow> {
    const picture = await preparePicture(input, options.max ?? MAX_SIDE);

    const checkRoom = () => {
      if (!isMadeFromOthers(kind)) {
        this.requireRoom(picture.data.length);
      }
    };

    checkRoom();

    const row: MediaRow = {
      id: createId('m').replace(/[-_]/g, 'x'),
      kind,
      mime: picture.mime,
      w: picture.width,
      h: picture.height,
      bytes: picture.data.length,
      created: Date.now(),
    };

    await this.#putPatiently(this.getKey(row), picture, options.wait ?? 0);

    try {
      checkRoom();
      this.addRow(row);
    } catch (error) {
      await this.files.remove([this.getKey(row)]);
      throw error;
    }

    return row;
  }

  async #putPatiently(key: string, picture: PreparedPicture, wait: number) {
    const end = Date.now() + wait;

    while (true) {
      try {
        await this.files.put(key, picture.data, picture.mime);
        return;
      } catch (error) {
        if (!isStorageUnavailable(error) || Date.now() > end) {
          throw error;
        }

        await new Promise(resolve => setTimeout(resolve, TRY_AGAIN_AFTER));
      }
    }
  }

  async read(id: string): Promise<Buffer> {
    const row = this.getRow(id);
    const picture = row && (await this.files.get(this.getKey(row)));
    if (!picture) {
      throw isGone();
    }

    return picture;
  }

  async exists(id: string) {
    const row = this.getRow(id);
    return !!row && !!(await this.files.head(this.getKey(row)));
  }

  getPicture(id: string, width?: number): Served {
    const row = this.getRow(id);
    if (!row) {
      throw isGone();
    }

    const enough = width && WIDTHS.find(each => each >= width);
    return enough && enough < row.w ? this.#showSmaller(row, enough) : this.#showOriginal(row);
  }

  showAs(look: PictureLook, id: string, width: number, resize: Resize): Served {
    const row = this.getRow(id);
    if (!row) {
      throw isGone();
    }

    const enough = WIDTHS.find(each => each >= width) ?? WIDTHS.at(-1)!;
    return this.#showSmaller(row, enough, `${look}-`, resize);
  }

  #showOriginal(row: MediaRow): Served {
    const key = this.getKey(row);

    return {
      type: row.mime,
      etag: row.id,
      load: async () => ({
        bytes: row.bytes,
        open: async span => {
          const file = await this.files.open(key, span);
          if (!file) {
            throw isGone();
          }

          return file.stream;
        },
      }),
    };
  }

  #showSmaller(row: MediaRow, width: number, look = '', resize = makeSmaller): Served {
    const key = this.getKey(row);
    const sizeKey = this.#sizeKey(row.id, width, look);

    return {
      type: 'image/webp',
      etag: `${row.id}-${look}${width}`,
      load: async () => {
        const picture = await this.#sized(key, sizeKey, width, resize);

        return {
          bytes: picture.length,
          open: async span => (span ? picture.subarray(span.from, span.to + 1) : picture),
        };
      },
    };
  }

  #sized(key: string, sizeKey: string, width: number, resize: Resize): Promise<Buffer> {
    const cached = this.#cache.get(sizeKey);
    if (cached) {
      return Promise.resolve(cached);
    }

    const alreadyMaking = this.#making.get(sizeKey);
    if (alreadyMaking) {
      return alreadyMaking;
    }

    const making = this.#aFewAtOnce(async () => {
      const picture =
        (await this.#storedSize(key, sizeKey)) ??
        (await this.#makeSize(key, sizeKey, width, resize));

      this.#cache.set(sizeKey, picture);
      return picture;
    }).finally(() => this.#making.delete(sizeKey));

    this.#making.set(sizeKey, making);
    return making;
  }

  async #storedSize(key: string, sizeKey: string) {
    return this.files.isWaiting(key) ? null : this.files.get(sizeKey);
  }

  async #makeSize(key: string, sizeKey: string, width: number, resize: Resize) {
    const original = await this.files.get(key);
    if (!original) {
      throw isGone();
    }

    const picture = await resize(original, width);

    const storing = this.files
      .put(sizeKey, picture, 'image/webp')
      .then(ignore, ignore)
      .finally(() => this.#storing.delete(sizeKey));

    this.#storing.set(sizeKey, storing);
    return picture;
  }

  async remove(id: string) {
    const row = this.getRow(id);
    if (!row) {
      return;
    }

    const sizeKeys = [
      ...WIDTHS.filter(width => width < row.w).map(width => this.#sizeKey(id, width)),
      ...LOOKS.flatMap(look => WIDTHS.map(width => this.#sizeKey(id, width, `${look}-`))),
    ];

    await Promise.allSettled(sizeKeys.map(key => this.#making.get(key)));
    await Promise.all(sizeKeys.map(key => this.#storing.get(key)));
    await this.files.remove([this.getKey(row), ...sizeKeys]);

    for (const key of sizeKeys) {
      this.#cache.delete(key);
    }

    this.deleteRow(id);
  }
}
