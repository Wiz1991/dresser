import { env } from 'cloudflare:workers';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { backup } from 'node:sqlite';
import { type FakeBucket, makeBucket } from '../fakes/bucket.ts';
import { type FakeObjectStorage, makeObjectStorage } from '../fakes/object-storage.ts';

export interface Cloud {
  storage: FakeObjectStorage;
  bucket: FakeBucket;
}

export function connectCloud(): Cloud {
  const bucket = makeBucket();
  env.PICTURES = bucket;
  return { storage: makeObjectStorage(), bucket };
}

export async function withDatabaseFile<T>(
  { storage }: Cloud,
  use: (path: string) => T | Promise<T>,
): Promise<T> {
  const folder = mkdtempSync(join(tmpdir(), 'komoda-database-'));
  const path = join(folder, 'copy.db');

  try {
    await backup(storage.database, path);
    return await use(path);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}
