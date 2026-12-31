import { exportZip } from '@komoda/server/features/system/backup/export.ts';
import { isStorageUnavailable } from '@komoda/server/storage/storage.ts';
import { describe, expect, it } from 'vitest';
import { aPicture, startStorage } from '../../fixtures/storage.ts';

const AWAY = new Error('no answer');

async function startWithPicture() {
  const started = startStorage();
  const picture = await started.media.save(await aPicture(), 'front');
  return { ...started, picture };
}

const getIds = (rows: { id: string }[]) => rows.map(row => row.id);

describe('while the bucket is away', () => {
  it('a new picture is refused with a clear sentence', async () => {
    const { media, bucket, picture } = await startWithPicture();
    bucket.failWith(AWAY);

    const error = await media.save(await aPicture(), 'front').catch(reason => reason);

    expect(isStorageUnavailable(error)).toBe(true);

    expect(error).toMatchObject({
      status: 503,
      code: 'storage',
      message: 'The pictures can’t be reached. Try again later.',
    });

    expect(getIds(media.getRows()), 'no row without a file').toEqual([picture.id]);
  });

  it('nothing is lost by deleting or by a backup', async () => {
    const { dresser: context, media, bucket, picture } = await startWithPicture();
    bucket.failWith(AWAY);

    await expect(media.remove(picture.id)).rejects.toMatchObject({ code: 'storage' });
    await expect(exportZip(context)).rejects.toMatchObject({ code: 'storage' });

    expect(getIds(media.getRows())).toEqual([picture.id]);
  });

  it('a page full of pictures gives up quickly once that is known', async () => {
    const { media, bucket, picture } = await startWithPicture();
    bucket.failWith(AWAY);
    await expect(media.read(picture.id)).rejects.toMatchObject({ code: 'storage' });
    const start = Date.now();

    const answers = await Promise.allSettled(
      Array.from({ length: 40 }, () => media.read(picture.id)),
    );

    expect(Date.now() - start).toBeLessThan(1500);
    expect(answers.every(answer => answer.status === 'rejected')).toBe(true);
  });

  it('a job waits for it without using up its tries', async () => {
    const { storage, media, jobs, bucket } = startStorage();
    let runs = 0;
    let deaths = 0;

    const savePicture = async () => {
      runs++;
      await media.save(await aPicture(), 'front');
    };

    const countDeath = () => {
      deaths++;
    };

    jobs.on('look', savePicture, { tries: 1, dead: countDeath });
    const { database } = storage;

    const job = () =>
      database.prepare('select state, tries, run_at from jobs').get() as unknown as {
        state: string;
        tries: number;
        run_at: number;
      };

    bucket.failWith(AWAY);

    jobs.add('look', {}, { key: 'k' });

    await expect.poll(() => runs).toBe(1);
    await expect.poll(() => job().run_at, { timeout: 5000 }).toBeGreaterThan(Date.now() + 30_000);
    expect(job()).toMatchObject({ state: 'queued', tries: 0 });
    expect(deaths).toBe(0);

    bucket.failWith();
    database.prepare('update jobs set run_at=0').run();
    jobs.start();

    await expect.poll(job, { timeout: 8000 }).toMatchObject({ state: 'done' });
    expect(media.getRows()).toHaveLength(1);
  });
});
