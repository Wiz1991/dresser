import { OWNER, runAsUser } from '@komoda/server/current-user.ts';
import type { Media } from '@komoda/server/storage/media.ts';
import { sendFile } from '@komoda/server/storage/serve.ts';
import { getUserFolder } from '@komoda/server/storage/storage.ts';
import Fastify from 'fastify';
import sharp from 'sharp';
import { describe, expect, it, vi } from 'vitest';
import { type FakeBucket } from '../../fakes/bucket.ts';
import {
  ANN,
  aPicture,
  startStorage,
  stopAfterTest,
  type TestStorage,
} from '../../fixtures/storage.ts';

const KEEP_FOR_A_YEAR = 'private, max-age=31536000, immutable';

function pictureServer(media: Media) {
  const app = Fastify();
  stopAfterTest(() => app.close());

  app.get<{ Params: { id: string }; Querystring: { w?: string } }>(
    '/media/:id',
    (request, reply) => {
      const width = request.query.w ? +request.query.w : undefined;

      return sendFile(request, reply, media.getPicture(request.params.id, width), {
        'cache-control': KEEP_FOR_A_YEAR,
      });
    },
  );

  return (address: string, headers = {}, method: 'GET' | 'HEAD' = 'GET') =>
    app.inject({ method, url: '/media/' + address, headers });
}

const getKeys = async ({ files }: TestStorage, prefix: string) =>
  (await files.list(prefix)).map(file => file.key).sort();

const watchSizes = (bucket: FakeBucket) => {
  const { mock } = vi.spyOn(bucket, 'put');
  return () => mock.calls.filter(([key]) => key.includes('sized')).length;
};

describe('files in the bucket', () => {
  function start() {
    const storage = startStorage({ page: 3 });
    return { ...storage, storage };
  }

  async function startWithPicture() {
    const started = start();
    const picture = await started.media.save(await aPicture(), 'front');

    return {
      ...started,
      picture,
      key: `u/${OWNER}/media/${picture.id}.jpg`,
      smallKey: `u/${OWNER}/sized/${picture.id}-320.webp`,
      get: pictureServer(started.media),
    };
  }

  describe('a picture', () => {
    it('is kept once, below the person it belongs to', async () => {
      const { storage, key } = await startWithPicture();

      expect(await getKeys(storage, getUserFolder(OWNER))).toEqual([key]);
    });

    it('is sent as it is kept, and may stay in the browser', async () => {
      const { media, picture, get } = await startWithPicture();

      const answer = await get(picture.id);

      expect(answer.statusCode).toBe(200);

      expect(answer.headers).toMatchObject({
        'content-type': 'image/jpeg',
        'content-length': String(picture.bytes),
        etag: `"${picture.id}"`,
        'accept-ranges': 'bytes',
        'cache-control': KEEP_FOR_A_YEAR,
      });

      expect(answer.rawPayload.length).toBe(picture.bytes);
      expect(answer.rawPayload.equals(await media.read(picture.id))).toBe(true);
    });

    it('gets a smaller size made once, also when twenty ask at the same time', async () => {
      const { storage, bucket, picture, key, smallKey, get } = await startWithPicture();
      const countSizes = watchSizes(bucket);

      const answers = await Promise.all(
        Array.from({ length: 20 }, () => get(picture.id + '?w=300')),
      );

      const [first] = answers;

      for (const answer of answers) {
        expect(answer.statusCode).toBe(200);
        expect(answer.rawPayload.equals(first.rawPayload)).toBe(true);
      }

      expect((await sharp(first.rawPayload).metadata()).width).toBe(320);
      await expect.poll(() => getKeys(storage, getUserFolder(OWNER))).toEqual([key, smallKey]);
      expect(countSizes()).toBe(1);
    });

    it('comes from memory the second time', async () => {
      const { storage, bucket, picture, key, smallKey, get } = await startWithPicture();
      await get(picture.id + '?w=300');
      await expect.poll(() => getKeys(storage, getUserFolder(OWNER))).toEqual([key, smallKey]);
      const asked = vi.spyOn(bucket, 'get');

      await get(picture.id + '?w=300');

      expect(asked).not.toHaveBeenCalled();
    });

    it('is framed for a product box once, and that goes with it', async () => {
      const { storage, media, picture, key } = await startWithPicture();
      const frame = (original: Buffer, width: number) => sharp(original).resize(width).toBuffer();
      const look = () =>
        runAsUser(OWNER, () => media.showAs('tile', picture.id, 300, frame).load());
      const tileKey = `u/${OWNER}/sized/${picture.id}-tile-320.webp`;

      await look();

      await expect.poll(() => getKeys(storage, getUserFolder(OWNER))).toEqual([key, tileKey]);
      await runAsUser(OWNER, () => media.remove(picture.id));
      expect(await getKeys(storage, getUserFolder(OWNER))).toEqual([]);
    });

    it('is gone with all its sizes, and an error is not kept by the browser', async () => {
      const { storage, media, picture, key, smallKey, get } = await startWithPicture();
      await get(picture.id + '?w=300');
      await expect.poll(() => getKeys(storage, getUserFolder(OWNER))).toEqual([key, smallKey]);

      await media.remove(picture.id);

      expect(await getKeys(storage, getUserFolder(OWNER))).toEqual([]);
      const answer = await get(picture.id + '?w=300');
      expect(answer.statusCode).toBe(404);
      expect(answer.headers['cache-control']).toBeUndefined();
    });

    it('that never was is not found', async () => {
      const { get } = await startWithPicture();

      expect((await get('mnothere1')).statusCode).toBe(404);
    });
  });

  describe.each([
    ['whole', ''],
    ['small', '?w=300'],
  ])('a browser that asks for a %s picture', (_, size) => {
    async function startWithAnswer() {
      const { picture, get } = await startWithPicture();
      const address = picture.id + size;
      const whole = await get(address);
      return { address, get, body: whole.rawPayload, etag: whole.headers.etag as string };
    }

    it('gets the part it wants', async () => {
      const { address, get, body } = await startWithAnswer();

      const answer = await get(address, { range: 'bytes=5-14' });

      expect(answer.statusCode).toBe(206);
      expect(answer.headers['content-range']).toBe(`bytes 5-14/${body.length}`);
      expect(answer.rawPayload.equals(body.subarray(5, 15))).toBe(true);
    });

    it('is told when there is no such part, and does not keep that answer', async () => {
      const { address, get } = await startWithAnswer();

      const answer = await get(address, { range: 'bytes=99999999-' });

      expect(answer.statusCode).toBe(416);
      expect(answer.headers['cache-control']).toBeUndefined();
    });

    it('is not sent again what it already has', async () => {
      const { address, get, etag } = await startWithAnswer();

      const answer = await get(address, { 'if-none-match': etag });

      expect(answer.statusCode).toBe(304);
      expect(answer.rawPayload.length).toBe(0);
    });

    it('gets all of it when its part is of another version', async () => {
      const { address, get } = await startWithAnswer();

      const answer = await get(address, { range: 'bytes=0-1', 'if-range': '"other"' });

      expect(answer.statusCode).toBe(200);
    });

    it('can ask for the headers alone', async () => {
      const { address, get, body } = await startWithAnswer();

      const answer = await get(address, {}, 'HEAD');

      expect(answer.statusCode).toBe(200);
      expect(answer.headers['content-length']).toBe(String(body.length));
      expect(answer.rawPayload.length).toBe(0);
    });
  });

  describe('two people', () => {
    async function startWithTwo() {
      const started = start();
      const { media } = started;
      const ofOwner = await runAsUser(OWNER, async () => media.save(await aPicture(), 'body'));
      const ofAnn = await runAsUser(ANN, async () => media.save(await aPicture('#aa2200'), 'body'));
      return { ...started, ofOwner, ofAnn, annsKey: `u/${ANN}/media/${ofAnn.id}.jpg` };
    }

    it('never see a picture of each other: neither files, nor sizes, nor memory', async () => {
      const { media, ofOwner, ofAnn } = await startWithTwo();
      const annsSmall = await runAsUser(ANN, () => media.getPicture(ofAnn.id, 160).load());
      await annsSmall.open();

      await runAsUser(OWNER, async () => {
        const ownSmall = await media.getPicture(ofOwner.id, 160).load();
        await ownSmall.open();
        expect(() => media.getPicture(ofAnn.id, 160)).toThrow('no longer exists');
        await expect(media.read(ofAnn.id)).rejects.toMatchObject({ status: 404 });
        expect(await media.exists(ofAnn.id)).toBe(false);
      });
    });

    it('cannot delete a picture of each other', async () => {
      const { storage, media, ofAnn, annsKey } = await startWithTwo();

      await runAsUser(OWNER, () => media.remove(ofAnn.id));

      expect(await runAsUser(ANN, () => media.exists(ofAnn.id))).toBe(true);
      expect(await getKeys(storage, getUserFolder(ANN))).toEqual([annsKey]);
    });

    it('cannot leave their folder with a crafted name', async () => {
      const { files } = await startWithTwo();

      expect(() => getUserFolder('../owner')).toThrow();
      expect(() => getUserFolder('')).toThrow();
      await expect(files.get(`u/${ANN}/../owner/x`)).rejects.toThrow('Not a storage key');
    });
  });

  it('are listed and deleted all, page by page', async () => {
    const { files } = start();

    for (const number of [1, 2, 3, 4, 5, 6, 7]) {
      await files.put(`u/x/media/m${number}`, Buffer.from('x'));
    }

    await files.put('u/y/media/m1', Buffer.from('two'));

    expect(await files.list('u/x/')).toHaveLength(7);
    await files.removeFolder('u/x/');
    expect((await files.list('')).map(({ key }) => key)).toEqual(['u/y/media/m1']);
  });
});
