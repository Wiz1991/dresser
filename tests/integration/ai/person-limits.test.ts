import { buffer } from 'node:stream/consumers';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { getAbilities } from '../../../server/ai/abilities.ts';
import { askAI } from '../../../server/ai/ask.ts';
import { runAsUser } from '../../../server/current-user.ts';
import { saveUpload } from '../../../server/features/imports/intake/uploads.ts';
import { exportZip } from '../../../server/features/system/backup/export.ts';
import { setIntegrationStatus } from '../../../server/integrations.ts';
import { checkServerSettings } from '../../../server/server-settings.ts';
import { getUserFolder } from '../../../server/storage/storage.ts';
import { type FakeAI, startFakeAI } from '../../fakes/ai.ts';
import { shirt } from '../../fakes/drawn.ts';
import { type FakePictures, startFakePictures } from '../../fakes/pictures.ts';
import { type FakePinterest, startFakePinterest } from '../../fakes/pinterest.ts';
import { converse } from '../../fixtures/assistant.ts';
import { setClock } from '../../fixtures/december.ts';
import { multipart } from '../../fixtures/dresser.ts';
import { withEnv } from '../../fixtures/environment.ts';
import { type Household, type Person, startHousehold } from '../../fixtures/household.ts';
import { anItem, NOW } from '../../fixtures/wardrobe.ts';

const A_QUESTION = { what: 'shirt', text: 'What is it?', schema: z.object({ name: z.string() }) };
const A_SEARCH = { ...A_QUESTION, web: { maxUses: 1, country: 'gb', domains: ['zara.com'] } };

let ai: FakeAI;
let home: Household;
let ben: Person;

beforeEach(async () => {
  ai = await startFakeAI();
  home = await startHousehold();
  withEnv({ ...ai.env, ANTHROPIC_API_KEY: 'fake', AI_PROVIDER: 'anthropic' });
  ai.answers.shirt = { name: 'Shirt' };
  ai.answers.chat = 'Hello.';
  ben = await home.letIn('ben@example.com');
});

afterEach(async () => {
  await home.close();
  await ai.close();
});

const ask = (person: Person, question = A_QUESTION) =>
  runAsUser(person.id, () => askAI(home.server, question));

const getCan = (person: Person) => runAsUser(person.id, () => getAbilities(home.server));
const getSystem = async (person: Person) => (await person.get('/api/system')).body.data;

async function aPicture() {
  const noise = { type: 'gaussian', mean: 128, sigma: 60 } as const;

  return sharp({ create: { width: 900, height: 900, channels: 3, background: '#888', noise } })
    .jpeg({ quality: 95 })
    .toBuffer();
}

const save = async (person: Person, kind: string) => {
  const picture = await aPicture();
  return runAsUser(person.id, () => home.server.media.save(picture, kind));
};

function restore(person: Person, zip: Buffer) {
  const file = { name: 'dresser.zip', type: 'application/zip', data: zip };
  const { body, type } = multipart([file]);
  return person.post('/api/restore', body, { headers: { 'content-type': type } });
}

describe('without limits', () => {
  it('nothing is counted or shown', async () => {
    await ask(ben);

    expect(runAsUser(ben.id, () => home.server.store.getValue('uses'))).toBeFalsy();
    expect(await getSystem(ben)).not.toHaveProperty('limits');
    expect(await getSystem(ben)).not.toHaveProperty('storageMb');
  });
});

describe('a limit for a month', () => {
  beforeEach(() => withEnv({ PERSON_READINGS: '2', PERSON_MESSAGES: '1' }));

  it('refuses one more without asking the AI', async () => {
    await ask(ben);
    await ask(ben);

    await expect(ask(ben)).rejects.toMatchObject({ status: 403, code: 'person_limit' });
    expect(ai.calls).toHaveLength(2);
    expect((await getSystem(ben)).limits.uses[1]).toEqual({ name: 'readings', used: 2, most: 2 });
  });

  it('counts for each person alone, and never for the owner', async () => {
    const eve = await home.letIn('eve@example.com');
    const owner = await home.enterOwner();
    await ask(ben);
    await ask(ben);

    for (let time = 0; time < 4; time++) {
      await ask(owner);
    }

    await expect(ask(eve)).resolves.toEqual({ name: 'Shirt' });
    expect(await getSystem(owner)).not.toHaveProperty('limits');
  });

  it('gives back what the AI did not answer', async () => {
    ai.odd.push(
      ...Array.from({ length: 12 }, () => ({ status: 401, type: 'authentication_error' })),
    );

    await expect(ask(ben)).rejects.toMatchObject({ code: 'ai_off' });
    expect((await getSystem(ben)).limits.uses[1]).toMatchObject({ used: 0 });
  });

  it('gives back what the AI did not take, and keeps what it answered badly', async () => {
    ai.odd.push({ status: 413, message: 'request too large' });
    await expect(ask(ben)).rejects.toMatchObject({ code: 'unreadable' });
    expect((await getSystem(ben)).limits.uses[1]).toMatchObject({ used: 0 });

    ai.odd.push({ text: '' }, { text: 'no JSON' });
    await expect(ask(ben)).rejects.toMatchObject({ code: 'unreadable' });
    expect((await getSystem(ben)).limits.uses[1]).toMatchObject({ used: 1 });
  });

  it('never lets more through at once', async () => {
    const asked = await Promise.allSettled(Array.from({ length: 6 }, () => ask(ben)));
    expect(asked.filter(({ status }) => status === 'fulfilled')).toHaveLength(2);
  });

  it.each([
    { PERSON_READINGS: '0', PERSON_SEARCHES: '5' },
    { PERSON_READINGS: '5', PERSON_SEARCHES: '1' },
    { PERSON_READINGS: '1', PERSON_SEARCHES: '5' },
  ])('saves a machine that is typed in, also with nothing left: %o', async limits => {
    withEnv(limits);
    await ask(ben).catch(() => {});
    await ask(ben, A_SEARCH).catch(() => {});

    const added = await ben.post('/api/machine', { brand: 'Bosch', model: 'WAX32' });
    expect(added.body.data).toMatchObject({ model: 'WAX32', state: 'ready' });
  });

  it('starts again with the next month, and the app keeps its buttons until then', async () => {
    setClock(NOW);
    await ask(ben);
    await ask(ben);
    await expect(ask(ben)).rejects.toThrow('You get more on the 1st.');
    expect(getCan(ben)).toMatchObject({ read: true, chat: true });

    setClock(NOW + 15 * 864e5);
    await expect(ask(ben)).resolves.toEqual({ name: 'Shirt' });
  });

  it('counts messages to the assistant', async () => {
    expect((await converse(ben, 'Hello')).text).toContain('Hello.');

    const refused = await converse(ben, 'And again');
    expect(refused.raw).toContain('You have used all your messages for this month');
    expect(ai.calls.filter(call => call.what === 'chat')).toHaveLength(1);
  });
});

describe('the turn of the month', () => {
  const HOUR = 36e5;
  const NEW_YEAR_IN_AUCKLAND = Date.UTC(2026, 11, 31, 11);

  beforeEach(async () => {
    withEnv({ PERSON_READINGS: '2' });
    setClock(NEW_YEAR_IN_AUCKLAND - HOUR);
    await ben.post('/api/zone', { zone: 'Pacific/Auckland' });
    await ask(ben);
    await ask(ben);
  });

  it('comes at midnight where the person is', async () => {
    await expect(ask(ben)).rejects.toMatchObject({ code: 'person_limit' });

    setClock(NEW_YEAR_IN_AUCKLAND + 60_000);
    await expect(ask(ben)).resolves.toEqual({ name: 'Shirt' });
  });

  it('comes once, also for somebody who then flies west', async () => {
    setClock(NEW_YEAR_IN_AUCKLAND + 60_000);
    await ask(ben);
    await ask(ben);

    await ben.post('/api/zone', { zone: 'America/Los_Angeles' });
    await expect(ask(ben)).rejects.toMatchObject({ code: 'person_limit' });
  });

  it('does not give a use of the old month to the new one', async () => {
    withEnv({ PERSON_READINGS: '3' });

    ai.answers.shirt = async () => {
      setClock(NEW_YEAR_IN_AUCKLAND + 60_000);
      ai.answers.shirt = { name: 'Shirt' };
      await ask(ben);

      ai.odd.push(
        ...Array.from({ length: 12 }, () => ({ status: 401, type: 'authentication_error' })),
      );

      return 'nothing that fits';
    };

    await expect(ask(ben)).rejects.toMatchObject({ code: 'ai_off' });
    expect((await getSystem(ben)).limits.uses[0]).toMatchObject({ used: 1 });
  });
});

describe('a trial', () => {
  beforeEach(() => withEnv({ PERSON_AI: 'trial', PERSON_READINGS: '1', PERSON_MESSAGES: '1' }));

  it('is given once, and then the AI is gone from the app', async () => {
    setClock(NOW);
    expect(getCan(ben)).toMatchObject({ read: true, chat: true, assistant: true });
    await ask(ben);
    await converse(ben, 'Hello');

    setClock(NOW + 60 * 864e5);
    expect(getCan(ben)).toMatchObject({ read: false, chat: false, assistant: false });
    await expect(ask(ben)).rejects.toThrow('Your AI trial is used up.');
  });

  it('has only what a number is set for', async () => {
    expect(getCan(ben)).toMatchObject({
      search: false,
      pictures: false,
      tryon: false,
      hear: false,
    });

    await expect(ask(ben, A_SEARCH)).rejects.toThrow('This isn’t part of your account.');
    expect(ai.calls).toHaveLength(0);
  });
});

describe('no AI', () => {
  it('leaves nothing but the owner with it, whatever numbers are set', async () => {
    withEnv({ PERSON_AI: 'none', PERSON_READINGS: '5' });
    const owner = await home.enterOwner();

    expect(getCan(ben)).toMatchObject({ read: false, chat: false, assistant: false });
    expect(getCan(owner)).toMatchObject({ read: true, chat: true, assistant: true });
    await expect(ask(ben)).rejects.toThrow('This isn’t part of your account.');
  });
});

describe('pictures by AI', () => {
  let painter: FakePictures;

  beforeEach(async () => {
    painter = await startFakePictures();
    withEnv({ ...painter.env, AI_PROVIDER: 'anthropic, openrouter' });
  });

  afterEach(() => painter.close());

  const orderPicture = () => ben.post('/api/items/shirt/flatlay', {});

  async function addShirt() {
    const front = await shirt({ ground: '#b9b2a4' });

    await runAsUser(ben.id, async () => {
      const { store, media } = home.server;
      const { id } = await media.save(front, 'photo');
      store.change(() => store.save('item', anItem({ id: 'shirt', photos: { front: id } })));
    });
  }

  it('are refused before anything is ordered when they are not included', async () => {
    withEnv({ PERSON_PICTURES: '0' });
    await addShirt();

    expect((await orderPicture()).body).toMatchObject({ code: 'no_images' });
    expect(painter.orders).toHaveLength(0);
  });

  it('gives back the one that a restart cut off', async () => {
    withEnv({ PERSON_PICTURES: '1' });
    await addShirt();
    painter.slow = 60_000;
    home.server.jobs.start();
    await orderPicture();
    await expect.poll(getUsedPictures, { timeout: 20_000 }).toBe(1);

    await home.restart();
    home.server.jobs.start();
    await home.server.jobs.waitUntilIdle();

    const [flatLay] = (await ben.state()).flatlays;
    expect(flatLay.error).toContain('The server restarted');
    expect(await getUsedPictures()).toBe(0);
  });

  const getUsedPictures = async () =>
    (await getSystem(ben)).limits.uses.find(({ name }: { name: string }) => name === 'pictures')
      .used;

  it('end with the last one', async () => {
    withEnv({ PERSON_PICTURES: '1' });
    await addShirt();
    home.server.jobs.start();

    expect((await orderPicture()).status).toBe(200);
    await home.server.jobs.waitUntilIdle(60_000);
    expect(painter.orders).toHaveLength(1);

    expect((await orderPicture()).body).toMatchObject({ code: 'person_limit' });
    expect(painter.orders).toHaveLength(1);
  });
});

describe('room for pictures', () => {
  beforeEach(() => withEnv({ PERSON_STORAGE_MB: '1' }));

  it('ends for new photos, but what is made from them is still kept', async () => {
    await save(ben, 'photo');
    await expect(fillUp()).rejects.toMatchObject({ status: 403, code: 'no_room' });
    await expect(save(ben, 'cut')).resolves.toBeTruthy();
    expect((await getSystem(ben)).storageMb).toBe(1);
  });

  it('ends for photos that arrive together too', async () => {
    const sent = await Promise.allSettled(Array.from({ length: 8 }, () => save(ben, 'photo')));

    const used = runAsUser(ben.id, () => home.server.media.getUsedBytes());
    expect(sent.some(({ status }) => status === 'rejected')).toBe(true);
    expect(used).toBeLessThanOrEqual(1e6);

    expect(await home.server.media.files.list(getUserFolder(ben.id))).toHaveLength(
      sent.filter(({ status }) => status === 'fulfilled').length,
    );
  });

  it('ends for a photo sent as something made from another one', async () => {
    const file = { name: 'shirt.jpg', type: 'image/jpeg', data: await aPicture() };
    const { body, type } = multipart([file], { kind: 'cut' });
    const send = () => ben.post('/api/media', body, { headers: { 'content-type': type } });

    for (let count = 0; count < 5; count++) {
      await send();
    }

    expect((await send()).status).toBe(403);
    const used = runAsUser(ben.id, () => home.server.media.getUsedBytes());
    expect(used).toBeGreaterThan(0);
    expect(used).toBeLessThanOrEqual(1e6);
  });

  it('comes back soon after clothes are deleted or a photo is replaced', async () => {
    withEnv({ PERSON_STORAGE_MB: '3' });
    setClock(NOW);
    const first = await save(ben, 'photo');
    const second = await save(ben, 'photo');
    const kept = await save(ben, 'photo');

    const add = (id: string, front: string) =>
      runAsUser(ben.id, () => {
        const { store } = home.server;
        store.change(() => store.save('item', anItem({ id, photos: { front } })));
      });

    add('one', first.id);
    add('two', second.id);

    await ben.delete('/api/items/one');
    await ben.patch('/api/items/two', { photos: { front: kept.id } });
    setClock(NOW + 13 * 60_000);
    home.server.jobs.start();
    await home.server.jobs.waitUntilIdle();

    const left = runAsUser(ben.id, () => home.server.media.getRows().map(row => row.id));
    expect(left).toEqual([kept.id]);
  });

  it('counts for receipts and mails as well', async () => {
    const receipt = Buffer.alloc(1_100_000, 'x');
    const save = runAsUser(ben.id, () => saveUpload(home.server, receipt, 'a.pdf', 'pdf'));

    await expect(save).rejects.toMatchObject({ code: 'no_room' });
  });

  it('lets a backup back in that is no larger than what is there already', async () => {
    withEnv({ PERSON_STORAGE_MB: '3' });
    const pictures = [await save(ben, 'photo'), await save(ben, 'photo')];

    runAsUser(ben.id, () => {
      const { store } = home.server;
      const photos = { front: pictures[0].id, back: pictures[1].id };
      store.change(() => store.save('item', anItem({ id: 'one', photos })));
    });

    const { zip } = await runAsUser(ben.id, () => exportZip(home.server));
    const backup = await buffer(zip);
    withEnv({ PERSON_STORAGE_MB: '1' });
    expect((await restore(ben, backup)).status).toBe(200);

    const eve = await home.letIn('eve@example.com');
    const refused = await restore(eve, backup);
    expect(refused.body).toMatchObject({ code: 'no_room' });
    expect(refused.body.error).toMatch(/need 2 MB, and you have 1 MB. Nothing was changed/);
  });

  it('is not there at all with 0', async () => {
    withEnv({ PERSON_STORAGE_MB: '0' });
    await expect(save(ben, 'photo')).rejects.toThrow('Pictures aren’t part of your account.');
  });

  it('never ends for the owner', async () => {
    const owner = await home.enterOwner();

    for (let time = 0; time < 5; time++) {
      await save(owner, 'photo');
    }
  });

  async function fillUp() {
    for (let time = 0; time < 12; time++) {
      await save(ben, 'photo');
    }
  }
});

describe('what is switched off', () => {
  let pinterest: FakePinterest;

  beforeEach(async () => {
    pinterest = await startFakePinterest();

    withEnv({
      ...pinterest.env,
      SWITCHED_OFF: 'gmail, Google-Calendar pinterest',
      GOOGLE_CLIENT_ID: 'id',
      GOOGLE_CLIENT_SECRET: 'secret',
    });
  });

  afterEach(() => pinterest.close());

  it('is off for everybody, also the owner', async () => {
    const owner = await home.enterOwner();
    expect(getCan(owner)).toMatchObject({ gmail: false, googleCalendar: false, pinterest: false });
  });

  it('leaves nothing of a Gmail that was connected before', async () => {
    runAsUser(ben.id, () => setIntegrationStatus(home.server, 'mail', 'on', 'Connected'));
    expect((await ben.state()).integrations).toEqual([]);

    withEnv({ SWITCHED_OFF: undefined });
    expect((await ben.state()).integrations).toMatchObject([{ id: 'mail', state: 'on' }]);
  });

  it('is refused when it is asked for anyway', async () => {
    const link = 'https://www.pinterest.com/someone/looks/';

    expect((await ben.post('/api/style/board', { link })).body.code).toBe('no_pinterest');
    expect((await ben.post('/api/google/mail', {})).body.code).toBe('no_google');
    expect((await ben.post('/api/google/calendar', {})).body.code).toBe('no_google');
  });
});

describe('a wrong setting', () => {
  it.each([
    [{ SWITCHED_OFF: 'gmial' }, 'SWITCHED_OFF does not know gmial'],
    [{ PERSON_AI: 'sometimes' }, 'PERSON_AI must be'],
    [{ PERSON_READINGS: '-3' }, 'PERSON_READINGS must be a whole number'],
    [{ PERSON_STORAGE_MB: '1GB' }, 'PERSON_STORAGE_MB must be a whole number'],
  ])('stops the start: %o', (setting, reason) => {
    withEnv(setting);
    expect(checkServerSettings).toThrow(reason);
  });
});
