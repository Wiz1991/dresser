import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { Item, TryOn } from '../../../domain/types.ts';
import type { AppContext } from '../../../server/context.ts';
import { pickModel } from '../../../server/features/pictures/try-on-model.ts';

const SUNBURST = 'openai/gpt-image-2.5-sunburst';
const NANO_BANANA = 'google/gemini-nano-banana-3';
const MUSE = 'meta/muse-image-2';
const tee = { id: 'tee', type: 'tee' } as Item;
const jeans = { id: 'jeans', type: 'jeans' } as Item;

const shirt = { photos: { shop: 'm1' } };
const found = { id: 'product', type: 'shirt' } as Item;

const dresserWith = (...tryons: TryOn[]) =>
  ({ store: { getAll: () => tryons } }) as unknown as AppContext;

const finished = (more: Partial<TryOn>): TryOn => ({
  id: 't1',
  ids: ['tee'],
  photo: 'me',
  state: 'ready',
  model: SUNBURST,
  created: 1,
  checks: [{ name: 'Colour', ok: false }],
  ...more,
});

beforeEach(() => {
  vi.stubEnv('IMAGE_MODEL', '');
  vi.stubEnv('OPENROUTER_API_KEY', 'fake');
  return () => vi.unstubAllEnvs();
});

describe('the model for a try-on', () => {
  test('is the most faithful one for own clothes, alone or as an outfit', () => {
    const context = dresserWith();

    const models = [[tee], [tee, jeans]].map(items => pickModel(context, items, { photo: 'me' }));

    expect(models.map(model => model.id)).toEqual([SUNBURST, SUNBURST]);
  });

  test('is the cheap one for a shop find', () => {
    const model = pickModel(dresserWith(), [found], { photo: 'me', product: shirt });

    expect(model.id).toBe(MUSE);
  });

  test('is another one after a picture with a wrong colour', () => {
    const own = pickModel(dresserWith(finished({})), [tee], { photo: 'me' });

    const find = pickModel(
      dresserWith(finished({ product: shirt, ids: [], model: MUSE })),
      [found],
      {
        photo: 'me',
        product: shirt,
      },
    );

    expect(own.id).toBe(NANO_BANANA);
    expect(find.id).toBe(SUNBURST);
  });

  test('stays the same when the colour was right, or the wrong one was of other clothes', () => {
    const right = finished({ checks: [{ name: 'Colour', ok: true }] });
    const others = finished({ ids: ['jeans'] });

    const models = [right, others].map(last =>
      pickModel(dresserWith(last), [tee], { photo: 'me' }),
    );

    expect(models.map(model => model.id)).toEqual([SUNBURST, SUNBURST]);
  });

  test('knows the names from before 0.9.0', () => {
    const last = finished({ model: `openrouter:${SUNBURST}` });

    const again = pickModel(dresserWith(last), [tee], { photo: 'me' });

    expect(again.id).toBe(NANO_BANANA);
  });

  test('is always the one named on the server', () => {
    vi.stubEnv('IMAGE_MODEL', 'bytedance-seed/seedream-5-0-flash');
    const context = dresserWith(finished({ model: 'bytedance-seed/seedream-5-0-flash' }));

    const model = pickModel(context, [found], { photo: 'me', product: shirt });

    expect(model.id).toBe('bytedance-seed/seedream-5-0-flash');
  });
});
