import { existsSync, mkdtempSync, readdirSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AppContext } from '@komoda/server/context.ts';
import { OWNER } from '@komoda/server/current-user.ts';
import { openDb } from '@komoda/server/database/db.ts';
import { users } from '@komoda/server/database/schema/index.ts';
import { Store } from '@komoda/server/database/store/store.ts';
import { Jobs } from '@komoda/server/jobs/jobs.ts';
import { Media } from '@komoda/server/storage/media.ts';
import { openFiles } from '@komoda/server/storage/move-to-bucket.ts';
import { patience } from '@komoda/server/storage/s3.ts';
import sharp from 'sharp';
import { afterEach } from 'vitest';
import { type FakeS3, startS3 } from '../fakes/s3.ts';

export const ANN = 'ann1234567';

Object.assign(patience, { connect: 500, silence: 500, pause: 5 });

const folders: string[] = [];
const running: (() => unknown)[] = [];
export const stopAfterTest = (stop: () => unknown) => running.push(stop);

afterEach(async () => {
  for (const stop of running.splice(0).reverse()) {
    await stop();
  }

  for (const folder of folders.splice(0)) {
    await rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 20 });
  }
});

export function aFolder() {
  const folder = mkdtempSync(join(tmpdir(), 'dresser-'));
  folders.push(folder);
  return folder;
}

export function filesIn(folder: string) {
  if (!existsSync(folder)) {
    return [];
  }

  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile())
    .map(entry => join(entry.parentPath, entry.name).slice(folder.length + 1))
    .sort();
}

export async function startBucket(options: { page?: number } = {}): Promise<FakeS3> {
  const bucket = await startS3(options);
  stopAfterTest(bucket.close);
  return bucket;
}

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

export type TestStorage = Awaited<ReturnType<typeof startStorage>>;

export async function startStorage(
  options: { env?: Record<string, string | undefined>; dir?: string } = {},
) {
  const dir = options.dir ?? aFolder();
  const store = new Store(openDb(':memory:'));
  addUser(store, OWNER, 'Sam');
  addUser(store, ANN, 'Ann');
  const files = await openFiles(dir, options.env ?? {});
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
  stopAfterTest(() => files.stop());
  const context = { store, media, jobs, log } as unknown as AppContext;
  return { dresser: context, store, media, files, jobs, log, dir, loggedErrors };
}

function addUser(store: Store, id: string, name: string) {
  const now = new Date();
  const email = `${name}@example.com`;

  store.db
    .insert(users)
    .values({ id, name, email, emailVerified: true, createdAt: now, updatedAt: now })
    .run();
}
