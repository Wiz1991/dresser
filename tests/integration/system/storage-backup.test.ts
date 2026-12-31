import { randomBytes } from 'node:crypto';
import { DAY } from '@komoda/domain/time.ts';
import { OWNER, runAsUser } from '@komoda/server/current-user.ts';
import { readDatabaseFile } from '@komoda/server/database/database-file.ts';
import {
  copyBeforeRestore,
  getCopies,
  removeOldCopies,
} from '@komoda/server/features/system/backup/database-copies.ts';
import { exportZip } from '@komoda/server/features/system/backup/export.ts';
import { openZip } from '@komoda/server/features/system/backup/read-zip.ts';
import { restoreZip } from '@komoda/server/features/system/backup/restore.ts';
import sharp from 'sharp';
import { describe, expect, it, vi } from 'vitest';
import { ANN, aPicture, readAll, startStorage } from '../../fixtures/storage.ts';

const PICTURES = 9;

const OWN_WORDS = {
  at: 1,
  summary: '',
  likes: [],
  avoids: [],
  pieces: [],
  corrected: 'Navy and plain',
};

const aLargePicture = () =>
  sharp(randomBytes(1500 * 1500 * 3), { raw: { width: 1500, height: 1500, channels: 3 } })
    .jpeg({ quality: 95 })
    .toBuffer();

describe('a backup of one person', () => {
  async function startWithWardrobe() {
    const started = startStorage({ page: 3 });
    const { media, store } = started;
    const ids: string[] = [];

    for (let number = 0; number < PICTURES; number++) {
      ids.push((await media.save(await aLargePicture(), 'front')).id);
    }

    store.markHandled('mail:1');
    store.setValue('finds:style', OWN_WORDS);
    store.setValue('finds:forgotten', { 'colour:burgundy': 5 });
    await runAsUser(ANN, async () => media.save(await aPicture(), 'front'));
    return { ...started, ids };
  }

  it('goes out a few pictures at a time, only as fast as it is read', async () => {
    const { dresser: context, bucket } = await startWithWardrobe();
    const read = vi.spyOn(bucket, 'get');

    const { zip } = await exportZip(context);
    await new Promise(resolve => setTimeout(resolve, 300));

    expect(read.mock.calls.length, 'nobody reads yet').toBeLessThan(PICTURES);
    await readAll(zip);
    expect(read).toHaveBeenCalledTimes(PICTURES);
  });

  it('comes back on another server for somebody else, whose neighbour keeps everything', async () => {
    const from = await startWithWardrobe();
    const backup = await readAll((await exportZip(from.dresser)).zip);
    const to = startStorage({ page: 3 });
    const ofOwner = await to.media.save(await aPicture(), 'front');
    await runAsUser(ANN, async () => to.media.save(await aPicture(), 'front'));

    const restored = await runAsUser(ANN, async () =>
      restoreZip(to.dresser, await openZip(backup)),
    );

    expect(restored).toMatchObject({ pictures: PICTURES });
    expect(restored.safety).toMatch(/^before-restore-/);

    await runAsUser(ANN, async () => {
      const ids = to.media.getRows().map(row => row.id);
      expect(ids.sort()).toEqual([...from.ids].sort());
      const original = await runAsUser(OWNER, () => from.media.read(from.ids[0]));
      expect((await to.media.read(from.ids[0])).equals(original)).toBe(true);
      expect(to.store.markHandled('mail:1')).toBe(false);
      expect(to.store.getValue('finds:style')).toEqual(OWN_WORDS);
      expect(to.store.getValue('finds:forgotten')).toEqual({ 'colour:burgundy': 5 });
    });

    expect(await runAsUser(OWNER, () => to.media.exists(ofOwner.id))).toBe(true);
  });

  it('is broken off, not quietly incomplete, when a picture is lost while it is made', async () => {
    const { dresser: context, files, ids } = await startWithWardrobe();

    const { zip } = await exportZip(context);
    zip.on('error', () => {});
    await files.remove(ids.map(id => `u/${OWNER}/media/${id}.jpg`));

    await expect(readAll(zip)).rejects.toThrow('gone');
  });
});

describe('the copies from before a restore', () => {
  async function startWithCopy() {
    const started = startStorage({ page: 3 });
    const { dresser: context, media } = started;
    const picture = await runAsUser(ANN, async () => media.save(await aPicture(), 'front'));
    await copyBeforeRestore(context);
    return { ...started, picture, pictureKey: `u/${ANN}/media/${picture.id}.jpg` };
  }

  it('hold everybody in one file', async () => {
    const { files, picture } = await startWithCopy();
    const [{ key }] = await files.list('backups/');

    const database = await readDatabaseFile((await files.get(key))!);
    const rows = database.select('select user_id, id from media');
    database.close();

    expect(rows).toEqual([{ user_id: ANN, id: picture.id }]);
  });

  it('are the last two of each person', async () => {
    const { dresser: context } = startStorage();

    for (const person of [OWNER, OWNER, OWNER, ANN]) {
      await runAsUser(person, () => copyBeforeRestore(context));
    }

    expect(await getCopies(context)).toHaveLength(3);
  });

  it('go after 30 days, with the pictures only they knew', async () => {
    const { dresser: context, files, media, picture, pictureKey } = await startWithCopy();
    runAsUser(ANN, () => media.deleteRow(picture.id));

    await removeOldCopies(context, Date.now() + 29 * DAY);
    expect(await files.head(pictureKey)).not.toBeNull();

    await removeOldCopies(context, Date.now() + 31 * DAY);
    expect(await files.head(pictureKey)).toBeNull();
    expect(await getCopies(context)).toEqual([]);
  });
});
