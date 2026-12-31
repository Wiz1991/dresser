import { redrawOnce } from '@komoda/server/features/pictures/redraw-once.ts';
import sharp from 'sharp';
import { expect, test } from 'vitest';
import { type Call } from '../../fakes/ai.ts';
import { shirt } from '../../fakes/drawn.ts';
import {
  add,
  call,
  f,
  flat,
  judgedAs,
  LOST_BUTTON,
  me,
  NO_POCKET,
  queued,
  r,
  SAME,
  startJudge,
  state,
  wear,
} from '../../fixtures/picture-app.ts';

test('a faithful product picture is shown at once, and the photo stays and can come back', async () => {
  await judgedAs(SAME);
  const tee = await add('tee');

  const flatLay = await flat(tee);

  const [made] = flatLay.candidates;
  expect(flatLay).toMatchObject({ state: 'ready', candidates: [{ score: expect.any(Number) }] });
  expect(made.score).toBeGreaterThan(0.9);

  expect(r.store.get('item', tee.id)!.photos).toEqual({
    ...tee.photos,
    flat: made.media,
    shown: 'flat',
  });

  const picture = await sharp(await r.media.read(made.media)).metadata();
  expect([picture.width, picture.height, picture.hasAlpha]).toEqual([1000, 1200, true]);
  const stored = await call('POST', `/api/flatlays/${flatLay.id}/choose`, { media: null });
  expect(stored.body.data.photos).toEqual({ ...tee.photos, shown: 'front' });
});

const wornAndJudgedAs = async (...verdicts: object[]) => {
  await startJudge(({ text }: Call) => {
    if (text.includes('worn: true')) {
      return { worn: true };
    }

    if (!text.includes('computer-made')) {
      return { details: ['Round collar'] };
    }

    return verdicts.length > 1 ? verdicts.shift() : verdicts[0];
  });
};

const TAKEN_OFF = {
  person: false,
  others: false,
  parts: [{ part: 'Collar', made: 'round', same: true, note: null }],
  overall: 'same',
};

test('clothes worn in the photo are taken off the person, from the photo itself', async () => {
  await wornAndJudgedAs(TAKEN_OFF);
  const tee = await add('tee');
  const { front } = tee.photos;
  r.store.change(() => r.store.save('item', { ...tee, photos: { front } }));

  const flatLay = await flat(tee);

  expect(f.orders).toHaveLength(1);
  expect(f.orders[0].prompt).toContain('Picture 1 is from its owner. Somebody wears');
  expect(f.orders[0].prompt).toContain('Leave out the person entirely');

  expect(r.store.get('item', tee.id)!.photos).toEqual({
    front,
    flat: flatLay.candidates[0].media,
    shown: 'flat',
  });
});

test('a picture that still shows the person is made again, and never shown', async () => {
  await wornAndJudgedAs({ ...TAKEN_OFF, person: true });
  const tee = await add('tee');

  const flatLay = await flat(tee);

  expect(f.orders).toHaveLength(2);
  expect(flatLay).toMatchObject({ state: 'failed', error: expect.stringContaining('hanger') });
  expect(r.store.get('item', tee.id)!.photos).toEqual(tee.photos);
});

test('a picture of worn clothes that lost one detail is made again', async () => {
  const lost = { part: 'Slit on the left', made: 'closed', same: false, note: 'no slit' };
  await wornAndJudgedAs({ ...TAKEN_OFF, parts: [lost], overall: 'close' }, TAKEN_OFF);

  const flatLay = await flat(await add('tee'));

  expect(f.orders).toHaveLength(2);
  expect(f.orders[0].prompt).toContain('It has: Round collar.');
  expect(f.orders[1].prompt).toContain('Slit on the left no slit');
  expect(flatLay.candidates).toMatchObject([{ score: 1 }]);
});

test('a detail the comparison did not find again is a mistake, whatever it says overall', async () => {
  const seen = [{ detail: 'Slit on the left', made: 'closed', same: false }];
  await judgedAs({ ...SAME, seen });

  const flatLay = await flat(await add('tee'));

  expect(f.orders).toHaveLength(2);
  expect(f.orders[0].prompt).toContain('It has: Round collar.');
  expect(f.orders[1].prompt).toContain('Slit on the left closed');
  expect(flatLay.candidates[0].score).toBe(0.5);
});

test('the server makes a picture again once, and it takes the place of the old one', async () => {
  await judgedAs(SAME);
  const tee = await add('tee');
  const [old] = (await flat(tee)).candidates;

  for (const _ of [1, 2]) {
    redrawOnce(r, [tee.id]);
    await r.jobs.waitUntilIdle();
  }

  expect(f.orders).toHaveLength(2);
  const { flat: shown } = r.store.get('item', tee.id)!.photos;
  expect(shown).toBeTruthy();
  expect(shown).not.toBe(old.media);
});

test('a photo is cut out when its product picture is ordered, and that cut-out is kept', async () => {
  const tee = await add('tee');
  const { front } = tee.photos;
  r.store.change(() => r.store.save('item', { ...tee, photos: { front } }));

  await flat(tee);
  const { cut } = r.store.get('item', tee.id)!.photos;
  expect((await sharp(await r.media.read(cut!)).metadata()).hasAlpha).toBe(true);

  await flat(tee);
  expect(r.store.get('item', tee.id)!.photos.cut).toBe(cut);
});

test('a new photo takes the cut-out of the old one away', async () => {
  const tee = await add('tee');
  const front = await r.media.save(await shirt({ ground: '#ffffff' }), 'photo');

  await call('PATCH', `/api/items/${tee.id}`, { photos: { back: front.id } });
  expect(r.store.get('item', tee.id)!.photos.cut).toBe(tee.photos.cut);

  await call('PATCH', `/api/items/${tee.id}`, { photos: { front: front.id } });
  expect(r.store.get('item', tee.id)!.photos.cut).toBeUndefined();
});

test('a photo of the back is not worn in place of the picture from the shop', async () => {
  await me();
  const tee = await add('tee');
  const { front } = tee.photos;
  const shop = await r.media.save(await shirt({ ground: '#ffffff' }), 'shop');
  r.store.change(() => r.store.save('item', { ...tee, photos: { shop: shop.id, back: front } }));

  expect((await wear([tee.id])).state).toBe('ready');

  expect(r.store.get('item', tee.id)!.photos.cut).toBeUndefined();
});

test('a product picture of a back that was replaced meanwhile is not shown', async () => {
  await judgedAs(SAME);
  const tee = await add('tee');
  const { front: back, cut } = tee.photos;
  r.store.change(() => r.store.save('item', { ...tee, photos: { back } }));
  const drawShirt = f.draw;

  f.draw = async (...order) => {
    await call('PATCH', `/api/items/${tee.id}`, { photos: { back: cut } });
    return drawShirt(...order);
  };

  expect((await flat(tee)).state).toBe('ready');

  expect(r.store.get('item', tee.id)!.photos.flat).toBeUndefined();
});

test('one picture is ordered, and the photo goes along in the request itself', async () => {
  await flat(await add('tee'));

  expect(f.orders).toHaveLength(1);
  const [order] = f.orders;
  expect(order.model).toBe('bytedance-seed/seedream-5-0-flash');
  expect(order.body).toMatchObject({ n: 1, aspect_ratio: '4:5', resolution: '1.5K' });
  expect(JSON.stringify(order.body)).not.toMatch(/https?:/);
});

test('a doubtful picture is only offered, and choosing it can be undone', async () => {
  await judgedAs(LOST_BUTTON);
  const tee = await add('tee');

  const { id, candidates } = await flat(tee);

  expect((await state()).items[0].photos).toEqual(tee.photos);
  const choose = (media: string) => call('POST', `/api/flatlays/${id}/choose`, { media });
  expect((await choose('mother')).status).toBe(404);
  const chosen = await choose(candidates[0].media);
  expect(chosen.body.data.photos).toMatchObject({ flat: candidates[0].media, shown: 'flat' });
  expect(r.store.getAll('flatlay')).toHaveLength(0);
  await call('POST', '/api/undo/' + chosen.body.undo);
  expect(r.store.get('item', tee.id)!.photos).toEqual(tee.photos);
});

test('a new picture does not push out the one that is shown', async () => {
  await judgedAs(SAME);
  const tee = await add('tee');
  const shown = (await flat(tee)).candidates[0].media;

  const [another] = (await flat(tee)).candidates;

  expect(another.media).not.toBe(shown);
  expect(r.store.get('item', tee.id)!.photos.flat).toBe(shown);
});

test('close-up and back go along with the photo', async () => {
  await judgedAs(SAME);
  const tee = await add('tee');
  const { cut, front } = tee.photos;

  r.store.change(() =>
    r.store.save('item', { ...tee, photos: { ...tee.photos, texture: cut, back: front } }),
  );

  await flat(tee);

  expect(f.orders[0].images).toHaveLength(3);
  expect(f.orders[0].prompt).toMatch(/Picture 2 is a close-up.*Picture 3 shows its back/);
});

test('a picture that lost a pocket is drawn once more, with the mistake named', async () => {
  await judgedAs(NO_POCKET, SAME);

  const flatLay = await flat(await add('tee'));

  expect(f.orders).toHaveLength(2);
  expect(f.orders[1].prompt).toContain('The chest pocket is missing');
  expect(flatLay.candidates).toHaveLength(1);
  expect(flatLay.candidates[0]).toMatchObject({ score: 1 });
});

test('when the better one has to wait, the first pictures are not judged or ordered again', async () => {
  let looks = 0;

  await startJudge(({ text }: Call) => {
    if (text.includes('worn: true')) {
      return { worn: false };
    }

    if (!text.includes('computer-made')) {
      return { details: ['Chest pocket'] };
    }

    looks++;
    return looks <= 1 ? NO_POCKET : SAME;
  });

  const drawShirt = f.draw;

  f.draw = async (...order) => {
    if (f.orders.length === 1 && !f.odd.length) {
      f.odd.push({ status: 503 });
    }

    return drawShirt(...order);
  };

  const tee = await add('tee');

  await call('POST', `/api/items/${tee.id}/flatlay`);
  await expect.poll(() => r.store.getAll('flatlay')[0].step, { timeout: 30000 }).toMatch(/^Busy/);
  queued();
  await r.jobs.waitUntilIdle();

  const [flatLay] = r.store.getAll('flatlay');
  expect(flatLay).toMatchObject({ state: 'ready', candidates: [{ score: 1 }] });
  expect(looks).toBe(2);
  expect(f.orders).toHaveLength(2);
}, 40000);
