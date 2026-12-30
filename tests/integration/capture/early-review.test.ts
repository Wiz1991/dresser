import { beforeEach, describe, expect, it } from 'vitest';
import type { Item } from '../../../domain/types.ts';
import { runAsUser } from '../../../server/current-user.ts';
import { SHARED_AT_ONCE } from '../../../server/jobs/jobs.ts';
import { shirtPhoto } from '../../fixtures/photo.ts';
import { type Shopping, startShopping } from '../../fixtures/shopping.ts';

let dresser: Shopping;

beforeEach(async () => {
  dresser = await startShopping();
  dresser.useAI();

  dresser.ai.answers.identify = {
    type: 'tee',
    name: 'Plain tee',
    colour: 'Navy',
    hex: '#101a80',
    pattern: null,
    texture: null,
    brand: null,
    dressiness: 2,
    warmth: 'normal',
    rain: false,
    unsure: [],
  };
});

const save = async (kind: string) => (await dresser.server.media.save(await shirtPhoto(), kind)).id;

async function photograph() {
  const { body } = await dresser.post('/api/drafts', { photos: { front: await save('front') } });
  return body.data.id as string;
}

const getDraft = (id: string) => runAsUser('owner', () => dresser.server.store.get('draft', id));

function keepCutoutsWaiting() {
  const { jobs } = dresser.server;
  const gate = Promise.withResolvers<void>();
  jobs.on('test.busy', () => gate.promise, { lane: 'cpu' });

  for (let i = 0; i < SHARED_AT_ONCE; i++) {
    runAsUser('owner', () => jobs.add('test.busy'));
  }

  return gate.resolve;
}

async function readWhileBusy() {
  const goOn = keepCutoutsWaiting();
  const id = await photograph();
  await expect.poll(() => getDraft(id)?.state).toBe('ready');
  return { id, goOn };
}

const measured = ({ colour, hex, pattern, src }: Partial<Item>) => ({
  colour,
  hex,
  pattern,
  source: src?.colour,
});

describe('a garment whose cut-out has to wait', () => {
  it('can be reviewed before, and ends up the same as without waiting', async () => {
    const { id, goOn } = await readWhileBusy();
    const early = getDraft(id)!.item;
    expect(early).toMatchObject({ type: 'tee', name: 'Plain tee', colour: 'Navy' });
    expect(early.hex).toBe('#101a80');

    goOn();
    await dresser.jobsDone();
    const late = measured(getDraft(id)!.item);
    expect(late.hex).not.toBe('#101a80');

    const other = await photograph();
    await dresser.jobsDone();
    expect(measured(getDraft(other)!.item)).toEqual(late);
  });

  it('gets its shade after it was saved', async () => {
    const { id, goOn } = await readWhileBusy();
    const accepted = await dresser.post(`/api/drafts/${id}/accept`, {});
    expect(accepted.status).toBe(200);

    goOn();
    await dresser.jobsDone();

    const item = dresser.server.store.getOrFail('item', accepted.body.data.id);
    expect(measured(item)).toMatchObject({ colour: 'Navy' });
    expect(item.hex).not.toBe('#101a80');
  });

  it('keeps the colour the person typed', async () => {
    const { id, goOn } = await readWhileBusy();
    await dresser.patch(`/api/drafts/${id}`, { item: { colour: 'Red', hex: '#c02020' } });

    goOn();
    await dresser.jobsDone();

    expect(measured(getDraft(id)!.item)).toMatchObject({
      colour: 'Red',
      hex: '#c02020',
      source: 'you',
    });
  });

  it('keeps the exact colour the person picked for a draft', async () => {
    const { id, goOn } = await readWhileBusy();
    await dresser.patch(`/api/drafts/${id}`, { item: { hex: '#ff00aa' } });

    goOn();
    await dresser.jobsDone();

    expect(getDraft(id)!.item).toMatchObject({ colour: 'Navy', hex: '#ff00aa' });
  });

  it('keeps the exact colour picked before it was identified', async () => {
    const goOn = keepCutoutsWaiting();
    const { jobs } = dresser.server;
    const gate = Promise.withResolvers<void>();
    jobs.on('test.ai', () => gate.promise, { lane: 'ai' });
    runAsUser('owner', () => jobs.add('test.ai'));

    const id = await photograph();
    await dresser.patch(`/api/drafts/${id}`, { item: { hex: '#ff00aa' } });
    gate.resolve();
    goOn();
    await dresser.jobsDone();

    expect(getDraft(id)!.item).toMatchObject({ colour: 'Navy', hex: '#ff00aa' });
  });

  it('keeps the exact colour picked after it was saved', async () => {
    const { id, goOn } = await readWhileBusy();
    const { body } = await dresser.post(`/api/drafts/${id}/accept`, {});
    await dresser.patch(`/api/items/${body.data.id}`, { hex: '#ff00aa' });

    goOn();
    await dresser.jobsDone();

    expect(await dresser.item(body.data.id)).toMatchObject({ colour: 'Navy', hex: '#ff00aa' });
  });

  it('gives its shade to a copy too', async () => {
    const { id, goOn } = await readWhileBusy();
    const { body } = await dresser.post(`/api/drafts/${id}/accept`, {});
    const copy = await dresser.post(`/api/items/${body.data.id}/copy`);

    goOn();
    await dresser.jobsDone();

    const { hex } = await dresser.item(body.data.id);
    expect(hex).not.toBe('#101a80');
    expect((await dresser.item(copy.body.data.id)).hex).toBe(hex);
  });

  it('gets its shade when saving it was undone', async () => {
    const { id, goOn } = await readWhileBusy();
    const { body } = await dresser.post(`/api/drafts/${id}/accept`, {});
    goOn();
    await dresser.jobsDone();

    expect((await dresser.post(`/api/undo/${body.undo}`)).status).toBe(200);
    await dresser.jobsDone();

    expect(getDraft(id)!.item.hex).not.toBe('#101a80');
  });

  it('is not cut out any more once it was deleted', async () => {
    const { id, goOn } = await readWhileBusy();
    await dresser.delete(`/api/drafts/${id}`);

    goOn();
    await dresser.jobsDone();

    expect(dresser.server.store.getAll('item')).toHaveLength(0);
    expect(getDraft(id)).toBeUndefined();
  });
});

it('a garment with a label waits for its colour, which tells the right product', async () => {
  const goOn = keepCutoutsWaiting();
  const photos = { front: await save('front'), label: await save('label') };
  const { body } = await dresser.post('/api/drafts', { photos });

  expect(dresser.ai.calls).toHaveLength(0);
  expect(getDraft(body.data.id)?.state).toBe('working');

  goOn();
  await dresser.jobsDone();
  expect(getDraft(body.data.id)?.state).toBe('ready');
});

it('a draft deleted while it was being read is read again when that is undone', async () => {
  const goOn = keepCutoutsWaiting();
  const photos = { front: await save('front'), label: await save('label') };
  const { id } = (await dresser.post('/api/drafts', { photos })).body.data;
  const { body } = await dresser.delete(`/api/drafts/${id}`);
  goOn();
  await dresser.jobsDone();

  await dresser.post(`/api/undo/${body.undo}`);
  await dresser.jobsDone();

  expect(getDraft(id)?.state).toBe('ready');
});

it('reading failed photos again starts a new draft, so the failed one can be deleted', async () => {
  const id = await photograph();
  await dresser.jobsDone();
  const { store } = dresser.server;
  const { item } = getDraft(id)!;

  runAsUser('owner', () =>
    store.change(() => store.save('draft', { ...getDraft(id)!, state: 'failed' })),
  );

  const again = await dresser.post('/api/drafts', { photos: { front: item.photos!.front } });
  await dresser.delete(`/api/drafts/${id}`);
  await dresser.jobsDone();

  expect(getDraft(again.body.data.id)).toMatchObject({ state: 'ready', item: { type: 'tee' } });
});
