import { copyFileSync, existsSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DAY } from '../../../domain/time.ts';
import { runAsUser } from '../../../server/current-user.ts';
import { deleteUnfinishedSignUps } from '../../../server/features/session/sign-up.routes.ts';
import { nightly } from '../../../server/features/system/backup/database-copies.ts';
import { StorageUnavailable } from '../../../server/storage/storage.ts';
import { startGoogle } from '../../fakes/google.ts';
import { MACHINE } from '../../fakes/machine.ts';
import { withEnv } from '../../fixtures/environment.ts';
import { Browser, GOOGLE_ENV } from '../../fixtures/google-browser.ts';
import { type Household, type Person, startHousehold } from '../../fixtures/household.ts';
import { aPhoto } from '../../fixtures/photo.ts';
import { routes } from '../../fixtures/routes.ts';
import { OWNER_EMAIL } from '../../fixtures/session.ts';

vi.mock('fastify', async load =>
  (await import('../../fixtures/routes.ts')).recordRoutes(await load()),
);

const BEN = 'ben@example.com';
const EVE = 'eve@example.com';
const YES = { adult: true, terms: true };
const LEGAL = {
  TERMS_URL: 'https://komoda.test/terms',
  PRIVACY_URL: 'https://komoda.test/privacy',
};
const CLOSED = { SIGN_UP: undefined, TERMS_URL: undefined, PRIVACY_URL: undefined };

let household: Household;
let google: ReturnType<typeof startGoogle>;
let owner: Person;

const start = async (env: Record<string, string | undefined>) => {
  withEnv({ ...GOOGLE_ENV, OWNER_EMAIL, UPDATE_COPY_DAYS: undefined, ...CLOSED, ...env });

  google = startGoogle([
    { sub: '2', email: BEN, name: 'Ben' },
    { sub: '3', email: EVE, name: 'Eve' },
    { sub: '4', email: 'kay@example.com', name: 'Not Kay', verified: false },
  ]);

  household = await startHousehold();
  owner = await household.enterOwner();
};

const comeIn = async (email: string) => {
  const browser = new Browser(household.server, google);
  const answer = await browser.signIn(email);
  return { browser, answer };
};

const signUp = async (email: string) => {
  const { browser } = await comeIn(email);
  const agreed = await browser.open('POST', '/api/agreement', YES);
  expect(agreed.status, agreed.text).toBe(200);
  return browser;
};

const NEEDS_NO_AGREEMENT =
  /^(?:GET \/api\/session|GET \/healthz|GET \/api\/shortcut\/.*|(?:GET|POST) \/api\/auth\/.*|POST \/api\/logout|POST \/api\/tablets\/pair|\S+ \/api\/agreement|\S+ \/api\/share\/:key|\S+ \/\*|\S+ \*)$/;

const getClosedRoutes = () => [...routes].filter(route => !NEEDS_NO_AGREEMENT.test(route));

const getId = async (browser: Browser) => (await browser.open('GET', '/api/session')).body.who;

afterEach(async () => {
  google.close();
  await household.close();
  withEnv({ ...CLOSED, UPDATE_COPY_DAYS: undefined });
});

describe('a server without sign-up', () => {
  beforeEach(() => start({}));

  it('lets nobody in who is not on the list', async () => {
    const { browser, answer } = await comeIn(BEN);

    expect(browser.isSignedIn).toBe(false);
    expect(answer.sentTo).toContain('error=');
    expect(household.server.people.getAll()).toHaveLength(1);
    const { body } = await browser.open('GET', '/api/session');
    expect(body).toEqual({ role: null, google: true, owner: true });
  });

  it('asks nobody for anything new', async () => {
    const ben = await household.letIn(BEN);

    expect((await ben.state()).me?.bodyConsent).toBeUndefined();
    const look = { skin: '#c99a7b' };
    expect((await ben.patch('/api/settings', { look })).status).toBe(200);
    expect((await ben.delete('/api/agreement')).status).toBe(409);
  });
});

describe('a server with open sign-up', () => {
  beforeEach(() => start({ SIGN_UP: 'open', ...LEGAL }));

  it('shows nothing before age and terms', async () => {
    const { browser } = await comeIn(BEN);
    const { body } = await browser.open('GET', '/api/session');

    expect(body).toMatchObject({
      role: 'owner',
      mustAgree: true,
      legal: { terms: LEGAL.TERMS_URL, privacy: LEGAL.PRIVACY_URL },
    });

    for (const url of ['/api/state', '/api/export', '/media/m123456789.jpg']) {
      expect((await browser.open('GET', url)).status, url).toBe(403);
    }

    expect((await browser.open('POST', '/api/tablets/code')).status).toBe(403);
    expect((await browser.open('POST', '/api/agreement', { terms: true })).status).toBe(400);
    expect((await browser.open('POST', '/api/agreement', { adult: true })).status).toBe(400);
    expect((await browser.open('GET', '/api/state')).status).toBe(403);

    expect((await browser.open('POST', '/api/agreement', YES)).status).toBe(200);
    expect((await browser.state()).me).toMatchObject({ email: BEN, bodyConsent: 'needed' });
  });

  it('opens no other address before that', async () => {
    const { browser } = await comeIn(BEN);
    const answers: string[] = [];

    for (const route of getClosedRoutes()) {
      const [method, url] = route.split(' ') as [Parameters<Browser['open']>[0], string];
      const body = method === 'GET' ? undefined : {};
      const answer = await browser.open(method, url.replace(/:\w+/g, 'x'), body);
      answers.push(`${answer.body?.code} ${route}`);
    }

    expect(answers.length).toBeGreaterThan(50);
    expect(answers.filter(answer => !answer.startsWith('must_agree'))).toEqual([]);
  });

  it('lets nobody in whose address Google has not checked', async () => {
    const { browser, answer } = await comeIn('kay@example.com');

    expect(answer.sentTo).toContain('error=');
    expect(browser.isSignedIn).toBe(false);
  });

  it('keeps out somebody who was removed and changed their address at Google', async () => {
    const browser = await signUp(BEN);
    await owner.delete(`/api/people/${await getId(browser)}`);
    google.close();
    google = startGoogle([{ sub: '2', email: 'new.ben@example.com', name: 'Ben' }]);

    const { browser: again } = await comeIn('new.ben@example.com');

    expect(again.isSignedIn).toBe(false);
  });

  it('offers nobody the washing machine of a stranger', async () => {
    const browser = await signUp(BEN);
    const { store } = household.server;
    runAsUser(owner.id, () => store.change(() => store.setValue('machine', MACHINE)));

    const offered = await browser.open('GET', '/api/machine/home');

    expect(offered.body.data).toEqual([]);
  });

  it('forgets somebody who cancels', async () => {
    const { browser } = await comeIn(BEN);

    expect((await browser.open('DELETE', '/api/agreement')).status).toBe(200);

    expect(browser.isSignedIn).toBe(false);
    expect(household.server.people.getAll()).toHaveLength(1);
  });

  it('does not take the account of somebody who agreed for an unfinished one', async () => {
    const ben = await signUp(BEN);
    await comeIn(EVE);
    const { server } = household;

    expect((await ben.open('DELETE', '/api/agreement')).status).toBe(409);
    deleteUnfinishedSignUps(server);
    expect(server.people.getAll()).toHaveLength(3);
    deleteUnfinishedSignUps(server, Date.now() + 2 * DAY);

    const emails = server.people.getAll().map(({ email }) => email);
    expect(emails).toEqual([OWNER_EMAIL, BEN]);
  });

  it('asks nothing of somebody who is on the list before they finish', async () => {
    const { browser } = await comeIn(BEN);
    withEnv({ ...CLOSED, ALLOWED_EMAILS: BEN });
    await household.restart();
    browser.server = household.server;

    expect((await browser.open('GET', '/api/session')).body.mustAgree).toBeUndefined();
    expect((await browser.state()).me).toMatchObject({ email: BEN });
    expect((await browser.state()).me?.bodyConsent).toBeUndefined();
    deleteUnfinishedSignUps(household.server, Date.now() + 2 * DAY);
    expect(household.server.people.getAll()).toHaveLength(2);
  });

  it('forgets unfinished sign-ups when the server changes to another way in', async () => {
    await signUp(BEN);
    await comeIn(EVE);
    withEnv({ ...CLOSED, SIGN_IN: 'none' });
    await household.restart();
    withEnv({ SIGN_IN: undefined });

    const emails = household.server.people.getAll().map(({ email }) => email);
    expect(emails).toEqual([OWNER_EMAIL, BEN]);
  });

  it('keeps people in when sign-up closes again', async () => {
    const ben = await signUp(BEN);
    withEnv({ SIGN_UP: 'closed' });

    expect((await ben.open('GET', '/api/state')).status).toBe(200);
    expect((await comeIn(BEN)).browser.isSignedIn).toBe(true);
    expect((await comeIn(EVE)).browser.isSignedIn).toBe(false);
  });

  it('lets the owner remove somebody, who stays out', async () => {
    const ben = await signUp(BEN);
    const id = await getId(ben);
    const { data } = (await owner.get('/api/people/signed-up')).body;
    expect(data).toEqual([{ id, name: 'Ben', email: BEN }]);
    expect((await ben.open('GET', '/api/people/signed-up')).status).toBe(403);
    expect((await ben.open('DELETE', `/api/people/${owner.id}`)).status).toBe(403);
    expect((await owner.delete(`/api/people/${owner.id}`)).status).toBe(404);

    expect((await owner.delete(`/api/people/${id}`)).status).toBe(200);

    expect((await ben.open('GET', '/api/state')).status).toBe(401);
    expect((await comeIn(BEN)).browser.isSignedIn).toBe(false);
    expect((await owner.get('/api/people/removed')).body.data).toHaveLength(1);
  });

  it('gives nobody access back who was taken off the list before', async () => {
    const eve = await household.letIn(EVE);
    withEnv({ ALLOWED_EMAILS: '' });

    expect((await eve.get('/api/state')).status).toBe(401);
    expect((await comeIn(EVE)).browser.isSignedIn).toBe(false);
  });

  describe('photos of a person and their colours', () => {
    const COLOURS = { look: { skin: '#c99a7b', born: 1990 } };

    it('are not kept without a yes', async () => {
      const ben = await signUp(BEN);
      await ben.open('PATCH', '/api/settings', { adultConfirmed: true });

      const refused = await ben.open('PATCH', '/api/settings', COLOURS);
      expect(refused.body.code).toBe('needs_consent');
      expect((await ben.open('POST', '/api/body/photos')).body.code).toBe('needs_consent');
      const born = { look: { born: 1990, skin: null } };
      expect((await ben.open('PATCH', '/api/settings', born)).status).toBe(200);

      expect((await ben.open('POST', '/api/consent/body')).status).toBe(200);
      expect((await ben.open('PATCH', '/api/settings', COLOURS)).status).toBe(200);
      expect((await ben.state()).me?.bodyConsent).toBe('given');
    });

    it('go when the yes is taken back, and nothing else does', async () => {
      const ben = await signUp(BEN);
      await ben.open('POST', '/api/consent/body');
      await ben.open('PATCH', '/api/settings', COLOURS);
      const { media, store } = household.server;

      const undone = await runAsUser(await getId(ben), async () => {
        const { id } = await media.save(await aPhoto(), 'body');
        store.change(() => store.save('bodyphoto', { id, kind: 'front', at: 1 }));
        return store.change(() => store.delete('bodyphoto', id), 'Photo deleted').undo;
      });

      expect(undone).toBeTruthy();
      expect((await ben.open('DELETE', '/api/consent/body')).status).toBe(200);
      await ben.open('POST', `/api/undo/${undone}`);

      const { bodyPhotos, settings, me } = await ben.state();
      expect(bodyPhotos).toEqual([]);
      expect(settings.look).toMatchObject({ born: 1990 });
      expect(settings.look.skin).toBeUndefined();
      expect(me?.bodyConsent).toBe('needed');
    });
  });

  it('deletes somebody again when an old copy of the database comes back', async () => {
    const ben = await signUp(BEN);
    const eve = await signUp(EVE);
    const { dir } = household.server;
    const copy = join(dir, 'copy.db');
    household.server.store.db.$client.prepare('vacuum into ?').run(copy);

    await ben.open('DELETE', '/api/account', { confirm: 'delete' });
    household.server.jobs.start();
    await household.server.jobs.waitUntilIdle();

    const emails = () => household.server.people.getAll().map(({ email }) => email);

    await household.restart({
      whileStopped: () => {
        rmSync(join(dir, 'dresser.db-wal'), { force: true });
        rmSync(join(dir, 'dresser.db-shm'), { force: true });
        copyFileSync(copy, join(dir, 'dresser.db'));
      },
    });

    expect(emails()).toEqual([OWNER_EMAIL, EVE]);
    eve.server = household.server;
    expect((await eve.open('GET', '/api/state')).status).toBe(200);
    expect((await signUp(BEN)).isSignedIn).toBe(true);
    await household.restart();
    expect(emails()).toEqual([OWNER_EMAIL, EVE, BEN]);
  });
});

describe('copies from before an update', () => {
  const OLD = 'before-update-2020-01-01T10-00-00-000Z.db';
  const NEW = `before-update-${new Date().toISOString().replace(/\W/g, '-')}.db`;

  const runNight = async () => {
    const folder = join(household.server.dir, 'backups');
    await mkdir(folder, { recursive: true });

    for (const name of [OLD, NEW, 'mine.db']) {
      writeFileSync(join(folder, name), 'copy');
    }

    await runAsUser(owner.id, () => nightly(household.server)).catch(() => {});
    return readdirSync(folder);
  };

  it('stay when nothing is set', async () => {
    await start({});

    expect(await runNight()).toEqual(expect.arrayContaining([OLD, NEW, 'mine.db']));
  });

  it('go after the days that are set', async () => {
    await start({ UPDATE_COPY_DAYS: '30' });

    const left = await runNight();

    expect(left).toEqual(expect.arrayContaining([NEW, 'mine.db']));
    expect(left).not.toContain(OLD);
    expect(existsSync(join(household.server.dir, 'dresser.db'))).toBe(true);
  });

  it('go also when there is no room for the copy of tonight', async () => {
    await start({ UPDATE_COPY_DAYS: '30' });
    const { files } = household.server.media;
    vi.spyOn(files, 'put').mockRejectedValue(new StorageUnavailable('full', 'ENOSPC'));

    expect(await runNight()).toEqual(expect.not.arrayContaining([OLD]));
  });
});

it.each([
  [{ SIGN_UP: 'yes' }, 'SIGN_UP must be'],
  [{ SIGN_UP: 'open' }, 'needs TERMS_URL'],
  [{ SIGN_UP: 'open', ...LEGAL, SIGN_IN: 'password' }, 'needs Google'],
  [{ TERMS_URL: 'javascript:alert(1)' }, 'TERMS_URL must be'],
  [{ UPDATE_COPY_DAYS: '0' }, 'UPDATE_COPY_DAYS must be'],
])('does not start with %o', async (env, reason) => {
  await start({});
  const { checkServerSettings } = await import('../../../server/server-settings.ts');
  withEnv({ SIGN_IN: undefined, ...env });

  expect(checkServerSettings).toThrow(reason);
  withEnv({ SIGN_IN: undefined });
});
