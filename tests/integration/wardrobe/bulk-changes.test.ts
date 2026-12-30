import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getColourFamily, getColourHex } from '../../../web/src/lib/colour.ts';
import { startDresser, type TestDresser } from '../../fixtures/dresser.ts';
import { CLOTHES } from '../../fixtures/nothing-on.ts';
import { anItem } from '../../fixtures/wardrobe.ts';

const { whiteTee, blackTee, stripedTee, whiteShirt, indigoJeans } = CLOTHES;

let dresser: TestDresser;

beforeEach(async () => {
  dresser = await startDresser({ sample: true });
});

afterEach(() => dresser.close());

const changeMany = (change: object) => dresser.post('/api/items/bulk', change);
const undo = (token: string) => dresser.post(`/api/undo/${token}`);
const itemIds = async () => (await dresser.state()).items.map(item => item.id);

describe('changing many items', () => {
  const change = {
    ids: [whiteTee, whiteShirt],
    set: { home: true, status: 'away' },
    tag: 'holiday',
  };

  it('changes all of them together', async () => {
    const answer = await changeMany(change);

    expect(answer.status).toBe(200);

    for (const id of change.ids) {
      expect(await dresser.item(id)).toMatchObject({
        home: true,
        status: 'away',
        tags: expect.arrayContaining(['holiday']),
      });
    }
  });

  it('takes a whole large wardrobe at once', async () => {
    const ids = Array.from({ length: 1200 }, () => whiteTee);

    const answers = await Promise.all([
      changeMany({ ids, tag: 'holiday' }),
      dresser.post('/api/laundry/basket', { ids, on: true }),
      dresser.post('/api/laundry/dry', { ids }),
    ]);

    expect(answers.map(answer => answer.status)).toEqual([200, 200, 200]);
  });

  it('does not hold the server for long with thousands of pieces', async () => {
    const { store } = dresser.server;
    const pieces = Array.from({ length: 3000 }, () => anItem({ type: 'tee' }));
    store.change(() => pieces.forEach(piece => store.save('item', piece)));
    const start = performance.now();

    const answer = await changeMany({ ids: pieces.map(piece => piece.id), tag: 'holiday' });

    expect(answer.status).toBe(200);
    expect(performance.now() - start).toBeLessThan(3000);
  });

  it('puts all of them back with one undo', async () => {
    const before = (await dresser.state()).items;
    const { body } = await changeMany(change);

    await undo(body.undo);

    expect((await dresser.state()).items).toEqual(before);
  });

  it('refuses a status that needs more than a tap', async () => {
    const answer = await changeMany({ ids: [whiteTee], set: { status: 'washing' } });

    expect(answer.status).toBe(400);
  });

  it('refuses a change to nothing', async () => {
    expect((await changeMany({ ids: [] })).status).toBe(400);
  });
});

describe('tagging many items', () => {
  it('adds a tag only once', async () => {
    await changeMany({ ids: [whiteShirt], tag: 'winter' });
    await changeMany({ ids: [whiteShirt], tag: 'winter' });

    expect((await dresser.item(whiteShirt)).tags).toEqual(['dates', 'stain', 'winter']);
  });

  it('says so when a piece has no room for one more, and tags nothing', async () => {
    const tags = Array.from({ length: 30 }, (_, index) => `tag ${index}`);
    await dresser.patch(`/api/items/${whiteShirt}`, { tags });

    const { status, body } = await changeMany({ ids: [whiteTee, whiteShirt], tag: 'winter' });

    expect(status).toBe(409);
    expect(body.error).toContain((await dresser.item(whiteShirt)).name);
    expect(body.error).toMatch(/already has 30 tags/);
    expect((await dresser.item(whiteTee)).tags).not.toContain('winter');
    expect((await changeMany({ ids: [whiteShirt], tag: 'tag 3' })).status).toBe(200);
    expect((await dresser.item(whiteShirt)).tags).toHaveLength(30);
  });

  it('takes a tag off and leaves the others', async () => {
    await changeMany({ ids: [whiteShirt], tag: 'winter' });

    await changeMany({ ids: [whiteShirt], untag: 'winter' });

    expect((await dresser.item(whiteShirt)).tags).toEqual(['dates', 'stain']);
  });
});

describe('deleting many items', () => {
  beforeEach(async () => {
    await dresser.post('/api/wear', { ids: [whiteTee, indigoJeans] });
  });

  it('also takes them off', async () => {
    await changeMany({ ids: [whiteTee, stripedTee], remove: true });

    const ids = await itemIds();
    expect(ids).not.toContain(whiteTee);
    expect(ids).not.toContain(stripedTee);
    expect((await dresser.state()).wearing!.ids).toEqual([indigoJeans]);
  });

  it('brings them back, and on, with undo', async () => {
    const { body } = await changeMany({ ids: [whiteTee, stripedTee], remove: true });

    await undo(body.undo);

    expect(await itemIds()).toEqual(expect.arrayContaining([whiteTee, stripedTee]));
    expect((await dresser.state()).wearing!.ids).toEqual([whiteTee, indigoJeans]);
  });
});

describe('a second one of the same', () => {
  it('starts clean and unworn, and leaves the first as it was', async () => {
    const original = await dresser.item(blackTee);

    const { body } = await dresser.post(`/api/items/${blackTee}/copy`, {});

    const copy = await dresser.item(body.data.id);
    expect(copy.id).not.toBe(blackTee);

    expect(copy).toMatchObject({
      name: original.name,
      brand: original.brand,
      comp: original.comp,
      art: original.art,
      status: 'ready',
      wears: 0,
      total: 0,
    });

    expect(copy.last).toBeUndefined();
    expect(await dresser.item(blackTee)).toEqual(original);
  });
});

describe('colours', () => {
  it.each([
    ['#1c1d21', 'Black'],
    ['#f3f2ee', 'White'],
    ['#a4a7ab', 'Grey'],
    ['#3b3d42', 'Grey'],
    ['#26304f', 'Navy'],
    ['#a9c0dc', 'Blue'],
    ['#5b6247', 'Green'],
    ['#d6cbb6', 'Beige'],
    ['#6d2430', 'Red'],
    ['#5a3521', 'Brown'],
    ['#e3a3b1', 'Pink'],
    ['#2d4a4a', 'Green'],
  ])('finds %s under %s, where a person would look', (hex, expected) => {
    expect(getColourFamily(hex)).toBe(expected);
  });

  it.each([
    ['Ecru and navy', '#efede6'],
    ['Off-white', '#f3f2ee'],
    ['Dark blue', '#26375e'],
    ['Zebra', null],
  ])('reads the name "%s" as %s', (name, expected) => {
    expect(getColourHex(name)).toBe(expected);
  });
});
