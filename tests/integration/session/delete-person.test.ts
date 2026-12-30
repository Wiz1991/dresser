import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OWNER, runAsUser } from '../../../server/current-user.ts';
import { StorageUnavailable } from '../../../server/storage/storage.ts';
import { startGoogle } from '../../fakes/google.ts';
import { withEnv } from '../../fixtures/environment.ts';
import { Browser, GOOGLE_ENV } from '../../fixtures/google-browser.ts';
import { type Household, type Person, startHousehold } from '../../fixtures/household.ts';
import { aPhoto } from '../../fixtures/photo.ts';
import { type Client, cookieIn, type Reply } from '../../fixtures/requests.ts';
import { OWNER_EMAIL } from '../../fixtures/session.ts';

const CONFIRMED = { confirm: 'delete' };
const BEN = 'ben@example.com';

let household: Household;

afterEach(() => household.close());

const folderOf = (id: string) => join(household.server.dir, 'u', id);

const rowsAbout = (id: string) => {
  const client = household.server.store.db.$client;

  const tables = client
    .prepare(
      "select m.name from sqlite_master m join pragma_table_info(m.name) c where m.type = 'table' and c.name = 'user_id'",
    )
    .pluck()
    .all() as string[];

  const isAbout = (table: string) =>
    client.prepare(`select 1 from "${table}" where user_id = ?`).get(id);

  const isKnown = client.prepare('select 1 from users where id = ?').get(id);
  return [...tables.filter(isAbout), ...(isKnown ? ['users'] : [])];
};

const furnish = async (person: Client, id: string) => {
  const { media, store } = household.server;
  await person.post('/api/sample');
  await person.post('/api/share-key');
  await person.patch('/api/items/s7', { brand: 'changed' });

  await runAsUser(id, async () => {
    const photo = await media.save(await aPhoto(), 'front');
    await media.files.put(media.getFileKey('manual.pdf'), Buffer.from('manual'));
    store.change(() => store.setValue('memory:m1', { id: 'm1', text: 'likes wool', at: 1 }));
    return photo;
  });
};

const deleteFiles = async () => {
  household.server.jobs.start();
  await household.server.jobs.waitUntilIdle();
};

describe('deleting an account, with Google', () => {
  let ann: Person;
  let ben: Person;

  beforeEach(async () => {
    household = await startHousehold();
    ann = await household.enterOwner();
    ben = await household.letIn(BEN);
    await furnish(ann, ann.id);
    await furnish(ben, ben.id);
  });

  it('takes everything of that person and nothing of the others', async () => {
    const annsTables = rowsAbout(ann.id);
    expect(rowsAbout(ben.id)).toEqual(expect.arrayContaining(['items', 'media', 'undo']));
    expect(existsSync(folderOf(ben.id))).toBe(true);

    const answer = await ben.delete('/api/account', CONFIRMED);
    await deleteFiles();

    expect(answer.status, answer.text).toBe(200);
    expect(answer.cookies.map(cookieIn)).toContain('dresser.session_token=');
    expect(rowsAbout(ben.id)).toEqual([]);
    expect(existsSync(folderOf(ben.id))).toBe(false);
    expect((await ben.get('/api/state')).status).toBe(401);
    expect(rowsAbout(ann.id)).toEqual(expect.arrayContaining(annsTables));
    expect(existsSync(folderOf(ann.id))).toBe(true);
    expect((await ann.state()).items.length).toBeGreaterThan(20);
  });

  it('gives an empty wardrobe to somebody who comes back', async () => {
    await ben.delete('/api/account', CONFIRMED);

    const again = await household.enter(BEN);

    expect(again.id).not.toBe(ben.id);
    expect((await again.state()).items).toEqual([]);
  });

  it('asks for the word first, and never deletes the owner', async () => {
    const unconfirmed = await ben.delete('/api/account');
    const wrong = await ben.delete('/api/account', { confirm: 'yes' });
    const owner = await ann.delete('/api/account', CONFIRMED);
    const stranger = await household.stranger.delete('/api/account', CONFIRMED);

    const statuses = [unconfirmed, wrong, owner, stranger].map(answer => answer.status);
    expect(statuses).toEqual([400, 400, 400, 401]);
    expect((await ben.state()).items.length).toBeGreaterThan(20);
    expect((await ann.state()).who).toBe(OWNER);
  });

  it('is not possible from a tablet', async () => {
    const tablet = await household.pairTablet(ben);

    expect((await tablet.delete('/api/account', CONFIRMED)).status).toBe(403);
  });

  it('leaves a shared tablet to the others on it', async () => {
    const tablet = await household.pairTablet(ann);
    await household.pairTablet(ben, { tablet });
    expect((await tablet.state()).who).toBe(ben.id);

    await ben.delete('/api/account', CONFIRMED);

    expect((await tablet.state()).who).toBe(ann.id);
  });

  it('deletes the files later when the storage does not answer', async () => {
    const { files } = household.server.media;
    const list = vi.spyOn(files, 'list').mockRejectedValue(new StorageUnavailable('away'));

    expect((await ben.delete('/api/account', CONFIRMED)).status).toBe(200);
    household.server.jobs.start();
    await expect.poll(() => list.mock.calls.length).toBeGreaterThan(0);
    expect(existsSync(folderOf(ben.id))).toBe(true);

    list.mockRestore();
    household.server.store.db.$client.prepare('update jobs set run_at = 0').run();
    await expect.poll(() => existsSync(folderOf(ben.id)), { timeout: 8000 }).toBe(false);
  });

  it('deletes the files also when the disk is too full to write down who was deleted', async () => {
    const { files } = household.server.media;
    const put = vi
      .spyOn(files, 'put')
      .mockRejectedValue(new StorageUnavailable('The disk is full', 'ENOSPC'));

    await ben.delete('/api/account', CONFIRMED);
    household.server.jobs.start();

    await expect.poll(() => put.mock.calls.length).toBeGreaterThan(0);
    expect(existsSync(folderOf(ben.id))).toBe(false);

    put.mockRestore();
    household.server.store.db.$client.prepare('update jobs set run_at = 0').run();
    const mark = join(household.server.dir, 'deleted', ben.id);
    await expect.poll(() => existsSync(mark), { timeout: 8000 }).toBe(true);
  });

  it('survives work that was still running for them', async () => {
    const { jobs, store } = household.server;
    let finish: (() => void) | undefined;
    const dead = vi.fn();

    const work = async () => {
      await new Promise<void>(resolve => {
        finish = resolve;
      });

      store.change(() => store.setValue('late', 1));
    };

    jobs.on('test.slow', work, { tries: 1, dead });
    jobs.start();
    runAsUser(ben.id, () => jobs.add('test.slow'));
    await vi.waitFor(() => expect(finish).toBeDefined());

    await ben.delete('/api/account', CONFIRMED);
    finish!();
    await jobs.waitUntilIdle();

    expect(dead).not.toHaveBeenCalled();
    expect(rowsAbout(ben.id)).toEqual([]);
    expect(runAsUser(ben.id, () => jobs.add('test.slow'))).toBeTruthy();
  });

  it('lets the owner delete the data of somebody who was taken off the list', async () => {
    const early = await ann.delete(`/api/people/${ben.id}/data`);
    expect(early.body.code).toBe('has_access');
    expect((await ann.get('/api/people/removed')).body.data).toEqual([]);

    withEnv({ ALLOWED_EMAILS: '' });
    const { data } = (await ann.get('/api/people/removed')).body;
    expect(data).toEqual([{ id: ben.id, name: expect.any(String), email: BEN }]);
    expect((await ann.delete(`/api/people/${ben.id}/data`)).status).toBe(200);
    await deleteFiles();

    expect(rowsAbout(ben.id)).toEqual([]);
    expect(existsSync(folderOf(ben.id))).toBe(false);
    expect((await ann.get('/api/people/removed')).body.data).toEqual([]);
    expect((await ann.delete(`/api/people/${ben.id}/data`)).status).toBe(404);
    expect((await ann.delete(`/api/people/${OWNER}/data`)).status).toBe(409);
  });

  it('leaves the data of others to the owner', async () => {
    const eve = await household.letIn('eve@example.com');
    withEnv({ ALLOWED_EMAILS: 'eve@example.com' });

    expect((await eve.get('/api/people/removed')).status).toBe(403);
    expect((await eve.delete(`/api/people/${ben.id}/data`)).status).toBe(403);
    expect(rowsAbout(ben.id)).toContain('items');
  });

  it('works for every table that belongs to a person', () => {
    const client = household.server.store.db.$client;

    const kept = client
      .prepare(
        `select m.name from sqlite_master m join pragma_table_info(m.name) c
        where m.type = 'table' and c.name = 'user_id' and not exists (
          select 1 from pragma_foreign_key_list(m.name) f
          where f."from" = 'user_id' and f."table" = 'users' and f.on_delete = 'CASCADE')`,
      )
      .pluck()
      .all();

    expect(kept).toEqual([]);
  });
});

it('takes back what Google allowed', async () => {
  withEnv({ ...GOOGLE_ENV, OWNER_EMAIL, ALLOWED_EMAILS: BEN });
  const google = startGoogle([{ sub: '2', email: BEN, name: 'Ben' }]);
  household = await startHousehold();
  withEnv({ ALLOWED_EMAILS: BEN });
  const browser = new Browser(household.server, google);
  await browser.signIn(BEN);
  await browser.connect('mail', BEN);

  const answer = await browser.open('DELETE', '/api/account', CONFIRMED);

  expect(answer.status, answer.text).toBe(200);
  expect(google.calls).toContain('revoke');
  expect(browser.isSignedIn).toBe(false);
  google.close();
});

describe('deleting an account, with passwords', () => {
  const ANN = { name: 'Ann', password: 'long enough' };
  const BENS = { name: 'Ben', password: 'bens password' };

  const getClient = (reply: Reply) => {
    expect(reply.status, reply.text).toBe(200);
    return household.client(reply.cookies.map(cookieIn).join('; '));
  };

  const signIn = (person: typeof ANN) => household.stranger.post('/api/sign-in', person);

  let ann: Client;
  let id: string;

  beforeEach(async () => {
    withEnv({ OWNER_EMAIL: undefined, ALLOWED_EMAILS: undefined, SIGN_IN: undefined });
    household = await startHousehold();
    ann = getClient(await household.stranger.post('/api/setup', ANN));
    id = (await ann.post('/api/people', BENS)).body.data.id;
  });

  it('needs the password', async () => {
    const ben = getClient(await signIn(BENS));

    const without = await ben.delete('/api/account', CONFIRMED);
    const wrong = await ben.delete('/api/account', { ...CONFIRMED, password: 'guess' });
    expect([without.status, wrong.status]).toEqual([403, 403]);
    expect(rowsAbout(id)).toContain('users');

    const right = await ben.delete('/api/account', { ...CONFIRMED, password: BENS.password });
    expect(right.status).toBe(200);
    expect(rowsAbout(id)).toEqual([]);
    expect((await signIn(BENS)).status).toBe(403);
  });

  it('frees the name of somebody whose data the owner deleted', async () => {
    const ben = getClient(await signIn(BENS));
    await ben.post('/api/items', { type: 'tee', name: 'Ben tee' });
    await ann.delete(`/api/people/${id}`);

    const { data } = (await ann.get('/api/people/removed')).body;
    expect(data).toEqual([{ id, name: 'Ben', email: '' }]);
    expect((await ann.delete(`/api/people/${id}/data`)).status).toBe(200);

    await ann.post('/api/people', BENS);
    const next = getClient(await signIn(BENS));
    expect((await next.state()).items).toEqual([]);
  });
});
