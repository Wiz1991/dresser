import { OWNER } from '@komoda/server/current-user.ts';
import { describe, expect, it } from 'vitest';
import { startDresser } from '../../fixtures/dresser.ts';
import { withEnv } from '../../fixtures/environment.ts';
import { signIn } from '../../fixtures/session.ts';
import { aPicture, stopAfterTest } from '../../fixtures/storage.ts';

const EVE = 'eve@example.com';

async function start() {
  const dresser = await startDresser({ modules: ['system'] });
  stopAfterTest(() => dresser.close());
  const { bucket } = dresser.cloud;

  const uploadPicture = async (colour?: string) =>
    dresser.upload('/api/media', [
      { name: 'a.jpg', type: 'image/jpeg', data: await aPicture(colour) },
    ]);

  const getAs = (cookie: string, url: string) => dresser.call('GET', url, undefined, { cookie });
  return { dresser, bucket, uploadPicture, getAs };
}

async function startWithPicture() {
  const started = await start();
  const picture = (await started.uploadPicture()).body.data;
  return { ...started, picture };
}

async function signInEve({ dresser }: Pick<Awaited<ReturnType<typeof start>>, 'dresser'>) {
  withEnv({ ALLOWED_EMAILS: EVE });
  return signIn(dresser.server, EVE);
}

describe('a picture sent to the app', () => {
  it('goes into the bucket', async () => {
    const { bucket, uploadPicture } = await start();

    const answer = await uploadPicture();

    expect(answer.status).toBe(200);
    expect([...bucket.files.keys()]).toEqual([`u/${OWNER}/media/${answer.body.data.id}.jpg`]);
  });

  it('comes out of the bucket, and may stay in the browser', async () => {
    const { dresser, picture } = await startWithPicture();

    const answer = await dresser.get(`/media/${picture.id}?w=300`);

    expect(answer.status).toBe(200);

    expect(answer.headers).toMatchObject({
      'content-type': 'image/webp',
      'cache-control': 'private, max-age=31536000, immutable',
      vary: expect.stringContaining('cookie'),
    });
  });

  it('is not there for anybody else', async () => {
    const started = await startWithPicture();
    const { getAs, picture } = started;
    const eve = await signInEve(started);

    expect((await getAs(eve, `/media/${picture.id}`)).status).toBe(404);
    expect((await getAs('', `/media/${picture.id}`)).status).toBe(401);
  });
});

describe('what the app says about the server', () => {
  it('is how many pictures there are, and nothing about storage', async () => {
    const { dresser, picture } = await startWithPicture();

    const { data } = (await dresser.get('/api/system')).body;

    expect(data).toMatchObject({ pictures: { n: 1, bytes: picture.bytes } });
    expect(Object.keys(data).sort()).toEqual(['pictures', 'url', 'version', 'weather']);
  });

  it('never includes the copies of the database, which hold everybody', async () => {
    const started = await startWithPicture();
    const { dresser, getAs } = started;
    const eve = await signInEve(started);

    for (const cookie of [dresser.cookie, eve]) {
      for (const url of [
        '/api/backups',
        '/api/backups/dresser-2026-12-22.db',
        '/api/storage/check',
      ]) {
        expect((await getAs(cookie, url)).status, url).toBe(404);
      }
    }
  });
});

describe('when the bucket turns the server away', () => {
  it('a new picture is refused as a matter of storage', async () => {
    const { bucket, uploadPicture } = await startWithPicture();
    bucket.failWith(new Error('denied'));

    const answer = await uploadPicture('#003300');

    expect(answer.status).toBe(503);
    expect(answer.body.code).toBe('storage');
  });

  it('a picture is missing for now only, and the rest of the app goes on', async () => {
    const { dresser, bucket, picture } = await startWithPicture();
    bucket.failWith(new Error('denied'));

    const answer = await dresser.get('/media/' + picture.id);

    expect(answer.status).toBe(503);
    expect(answer.headers['cache-control']).toBeUndefined();
    expect((await dresser.get('/api/state')).status).toBe(200);
  });
});
