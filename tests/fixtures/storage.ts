import type { AppContext } from '@komoda/server/context.ts';
import { OWNER } from '@komoda/server/current-user.ts';
import { openDb } from '@komoda/server/database/db.ts';
import { users } from '@komoda/server/database/schema/index.ts';
import { Store } from '@komoda/server/database/store/store.ts';
import { Jobs } from '@komoda/server/jobs/jobs.ts';
import { Files } from '@komoda/server/storage/files.ts';
import { Media } from '@komoda/server/storage/media.ts';
import sharp from 'sharp';
import { afterEach } from 'vitest';
import { makeBucket } from '../fakes/bucket.ts';
import { makeObjectStorage } from '../fakes/object-storage.ts';

export const ANN = 'ann1234567';

const running: (() => unknown)[] = [];
export const stopAfterTest = (stop: () => unknown) => running.push(stop);

afterEach(async () => {
  for (const stop of running.splice(0).reverse()) {
    await stop();
  }
});

export const aPicture = (colour = '#26304f') =>
  sharp({ create: { width: 900, height: 1100, channels: 3, background: colour } })
    .jpeg()
    .toBuffer();

export async function readAll(stream: AsyncIterable<Buffer>) {
  const chunks: Buffer[] = [];

  for await (const chunk of stream) {
    chunks.push(chunk);
  }

  return Buffer.concat(chunks);
}

export type TestStorage = ReturnType<typeof startStorage>;

export function startStorage(options: { page?: number } = {}) {
  const bucket = makeBucket(options);
  const storage = makeObjectStorage();
  const store = new Store(openDb(storage));
  addUser(store, OWNER, 'Sam');
  addUser(store, ANN, 'Ann');
  const files = new Files(bucket);
  const media = new Media(store, files);
  const loggedErrors: object[] = [];

  const log = {
    info: () => {},
    warn: () => {},
    error: (details: object) => {
      loggedErrors.push(details);
    },
  };

  const jobs = new Jobs(store, log);
  stopAfterTest(() => jobs.stop());
  const context = { store, media, jobs, log } as unknown as AppContext;
  return { dresser: context, store, media, files, jobs, log, bucket, storage, loggedErrors };
}

function addUser(store: Store, id: string, name: string) {
  const now = new Date();
  const email = `${name}@example.com`;

  store.db
    .insert(users)
    .values({ id, name, email, emailVerified: true, createdAt: now, updatedAt: now })
    .run();
}
