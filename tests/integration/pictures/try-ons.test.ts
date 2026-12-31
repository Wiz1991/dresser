import type { Item, TryOn } from '@komoda/domain/types.ts';
import { deleteUnusedOrders } from '@komoda/server/features/pictures/pictures.routes.ts';
import sharp from 'sharp';
import { expect, test } from 'vitest';
import { figure } from '../../fakes/drawn.ts';
import { add, call, f, flat, me, r, state, upload, wear } from '../../fixtures/picture-app.ts';

test('try-on asks for confirmation first, and refuses what it should', async () => {
  const tee = await add('tee');

  expect((await call('POST', '/api/tryon', { ids: [tee.id] })).body).toMatchObject({
    code: 'confirm_adult',
  });

  expect((await upload(await figure())).json().code).toBe('confirm_adult');
  r.store.change(() => r.store.setSettings({ adultConfirmed: true }));
  expect((await call('POST', '/api/tryon', { ids: [tee.id] })).body.code).toBe('no_photo');

  const dark = await upload(
    await sharp(await figure())
      .modulate({ brightness: 0.15 })
      .jpeg()
      .toBuffer(),
  );

  expect(dark.statusCode).toBe(422);
  expect(dark.json().error).toMatch(/dark/);

  expect(
    (
      await upload(
        await sharp(await figure())
          .modulate({ brightness: 0.15 })
          .jpeg()
          .toBuffer(),
        'front',
        { anyway: '1' },
      )
    ).statusCode,
  ).toBe(200);

  await me();
  expect((await state()).bodyPhotos).toHaveLength(1);
  const no = async (it: Item) => (await call('POST', '/api/tryon', { ids: [it.id] })).body.code;
  expect(await no(await add('swimwear'))).toBe('not_tried');
  expect(await no(await add('tee', {}, { name: 'Lace bralette' }))).toBe('not_tried');

  expect(await no(await add('tee', {}, { photos: {}, art: { type: 'tee', color: '#fff' } }))).toBe(
    'no_picture',
  );

  expect(
    (await call('POST', '/api/tryon', { ids: [(await add('jeans')).id, (await add('chinos')).id] }))
      .body.code,
  ).toBe('clash');

  expect((await call('POST', '/api/tryon', { ids: [] })).status).toBe(400);
  expect(f.orders).toHaveLength(0);
});

test('one garment goes to a try-on model, and the result says what changed besides the clothes', async () => {
  const photo = await me();
  const t = await wear([(await add('tee')).id]);
  expect(t.state, t.error).toBe('ready');
  expect(t).toMatchObject({ photo, model: 'openai/gpt-image-2.5-sunburst' });

  expect(t.checks!.map(c => [c.name, c.ok])).toEqual([
    ['Colour', true],
    ['Face', true],
    ['Background', true],
    ['Body', true],
  ]);

  f.draw = async () =>
    sharp(await figure({ face: 'b', wall: '#7f9db5', top: '#2f4a78' }))
      .png()
      .toBuffer();

  const tryOn = await wear([(await add('tee')).id]);

  expect(tryOn.checks!.filter(c => !c.ok).map(c => c.name)).toEqual(
    expect.arrayContaining(['Face', 'Background']),
  );

  expect((await call('PATCH', '/api/tryon/' + t.id, { keep: true })).body.data.keep).toBe(true);
  const d = await call('DELETE', '/api/tryon/' + t.id);
  expect(r.store.get('tryon', t.id)).toBeUndefined();
  await call('POST', '/api/undo/' + d.body.undo);
  expect(r.store.get('tryon', t.id)!.keep).toBe(true);
});

test('a garment that was not cut out yet is cut out for its try-on', async () => {
  await me();
  const tee = await add('tee');
  const { front } = tee.photos;
  r.store.change(() => r.store.save('item', { ...tee, photos: { front } }));

  expect(await wear([tee.id])).toMatchObject({ state: 'ready' });
  expect(r.store.get('item', tee.id)!.photos).toMatchObject({ front, cut: expect.any(String) });
});

test('an outfit goes in layers, inside out, with the calculated fit in words', async () => {
  await me();

  expect(
    (
      await upload(
        await sharp(await figure())
          .extract({ left: 200, top: 40, width: 500, height: 500 })
          .resize(900)
          .jpeg()
          .toBuffer(),
        'face',
      )
    ).statusCode,
  ).toBe(200);

  const coat = await add(
    'coat',
    { fill: '#55483a' },
    { colour: 'Brown', hex: '#55483a', fit: { chest: 56, length: 95 } },
  );

  const tee = await add('tee');
  const jeans = await add('jeans', { sleeves: false });
  const shoes = await add('sneaker', { w: 0.5 });
  const tryOn = await wear([coat.id, shoes.id, tee.id, jeans.id]);
  expect(tryOn.state, tryOn.error).toBe('ready');
  expect(tryOn.ids).toEqual([jeans.id, tee.id, coat.id, shoes.id]);
  const order = f.orders[0];
  expect(order.images).toHaveLength(6);

  expect(order.prompt).toMatch(
    /navy jeans \(picture 2\), navy t-shirt \(picture 3\), brown coat \(picture 4\), navy trainers \(picture 5\)/i,
  );

  expect(order.prompt).toMatch(/hem ends mid-thigh, 14 cm looser than the chest/);
  expect(order.prompt).toMatch(/worn open/);
  expect(order.prompt).toMatch(/Picture 6 is a close-up of the same person/);
  expect(order.body).toMatchObject({ size: '1360x2416', quality: 'high' });
});

const addFace = async () => {
  const face = await sharp(await figure())
    .extract({ left: 200, top: 40, width: 500, height: 500 })
    .resize(900)
    .jpeg()
    .toBuffer();

  expect((await upload(face, 'face')).statusCode).toBe(200);
};

const makeStudio = async (pose?: string) => {
  const x = await call('POST', '/api/body/studio', { pose });
  expect(x.status, JSON.stringify(x.body)).toBe(200);
  await r.jobs.waitUntilIdle();
  return r.store.get('tryon', x.body.data.id) as TryOn;
};

test('a studio photo is made from the front and the face, and try-ons start from it once it is chosen', async () => {
  const front = await me();
  await addFace();

  const made = await makeStudio('walking');

  expect(made).toMatchObject({ state: 'ready', ids: [], photo: front });
  expect(f.orders[0].images).toHaveLength(2);
  expect(f.orders[0].prompt).toMatch(/fashion photo.*Picture 2 is a close-up/);
  expect(f.orders[0].prompt).toMatch(/Pose: walking/);
  const tee = await add('tee');
  expect((await wear([tee.id])).photo).toBe(front);

  const chosen = await call('POST', `/api/body/studio/${made.id}/choose`, {});

  expect(chosen.body.data).toMatchObject({ id: made.media, kind: 'studio' });
  expect((await wear([tee.id])).photo).toBe(made.media);

  await call('DELETE', '/api/tryon/' + made.id);
  await deleteUnusedOrders(r, Date.now() + 60 * 60_000);
  expect(await r.media.exists(made.media!)).toBe(true);
});

test('only one studio photo is in use, and it is never made without a face', async () => {
  await me();
  expect((await call('POST', '/api/body/studio', {})).body.code).toBe('no_face');
  await addFace();
  const [one, other] = [await makeStudio(), await makeStudio()];

  await call('POST', `/api/body/studio/${one.id}/choose`, {});
  await call('POST', `/api/body/studio/${other.id}/choose`, {});

  const inUse = r.store.getAll('bodyphoto').filter(({ kind }) => kind === 'studio');
  expect(inUse.map(({ id }) => id)).toEqual([other.media]);
  const tryOn = await wear([(await add('tee')).id]);
  expect((await call('POST', `/api/body/studio/${tryOn.id}/choose`, {})).status).toBe(409);
});

test('an own close-up of the cloth goes along, after the clothes and before the face', async () => {
  await me();
  await addFace();
  const tee = await add('tee', {}, { name: 'Oversized T-shirt' });

  r.store.change(() =>
    r.store.save('item', { ...tee, photos: { ...tee.photos, texture: tee.photos.front } }),
  );

  const tryOn = await wear([tee.id]);

  expect(tryOn.state, tryOn.error).toBe('ready');
  const [{ images, prompt }] = f.orders;
  expect(images).toHaveLength(4);
  expect(prompt).toMatch(/oversized navy t-shirt \(picture 2\)/i);
  expect(prompt).toMatch(/Picture 3 is a close-up of the cloth/);
  expect(prompt).toMatch(/Picture 4 is a close-up of the same person/);
});

test('pictures of the person are private and really go after deletion', async () => {
  const photo = await me();
  const p = await call('POST', '/api/tablets/code');
  const t = await call('POST', '/api/tablets/pair', { code: p.body.code, name: 'Hall' }, '');
  const tablet = String(t.headers['set-cookie']).split(';')[0];
  expect((await call('GET', '/media/' + photo)).status).toBe(200);
  expect((await call('GET', '/media/' + photo, undefined, tablet)).status).toBe(403);
  expect((await call('GET', '/media/' + photo, undefined, '')).status).toBe(401);
  await call('DELETE', '/api/body/photos/' + photo);
  const tidy = (now?: number) => deleteUnusedOrders(r, now);
  await tidy();
  expect(await r.media.exists(photo)).toBe(true);
  await tidy(Date.now() + 25 * 6e4);
  expect(await r.media.exists(photo)).toBe(false);
});

test('screens never hear who made a picture', async () => {
  await me();
  const tee = await add('tee');
  await flat(tee);
  await wear([tee.id]);

  const shown = await state();

  expect(shown.can).toMatchObject({ pictures: true, tryon: true });
  expect(JSON.stringify(shown)).not.toMatch(/openrouter|openai|gpt-|seedream|"calls"|"model"/i);
});

test('IMAGE_MODEL makes every picture', async () => {
  process.env.IMAGE_MODEL = 'maker/new-model';
  await me();
  const tee = await add('tee');

  await flat(tee);
  await wear([tee.id]);

  expect(f.orders.map(({ model }) => model)).toEqual(['maker/new-model', 'maker/new-model']);
  expect(f.orders[0].body).toMatchObject({ aspect_ratio: '4:5', resolution: '1K' });
});

test('a server that names another service for pictures makes none', async () => {
  process.env.IMAGE_PROVIDER = 'gemini';
  const tee = await add('tee');

  const asked = await call('POST', `/api/items/${tee.id}/flatlay`);

  expect(asked.body.code).toBe('no_images');
  expect((await state()).can).toMatchObject({ pictures: false, tryon: false });
});
