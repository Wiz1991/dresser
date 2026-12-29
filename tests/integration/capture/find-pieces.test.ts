import { beforeEach, describe, expect, it } from 'vitest';
import { readPieces } from '../../../server/features/capture/find-pieces.ts';
import { aPhoto } from '../../fixtures/photo.ts';
import { type Shopping, startShopping } from '../../fixtures/shopping.ts';

const JUMPER = { name: 'navy jumper', left: 100, top: 100, right: 400, bottom: 500 };
const JEANS = { name: 'Jeans', left: 600, top: 100, right: 900, bottom: 900 };

describe('clothes found in one photo', () => {
  it('get a box with some room around it, as shares of the photo', () => {
    const [jumper] = readPieces({ pieces: [JUMPER] });

    expect(jumper.name).toBe('Navy jumper');
    expect(jumper.box.x).toBeCloseTo(0.08);
    expect(jumper.box.y).toBeCloseTo(0.08);
    expect(jumper.box.width).toBeCloseTo(0.34);
    expect(jumper.box.height).toBeCloseTo(0.44);
  });

  it('stay inside the photo, also when the edges come in the wrong order', () => {
    const turned = { name: 'Coat', left: 1100, top: 990, right: 700, bottom: -40 };

    const [{ box }] = readPieces({ pieces: [turned] });

    expect(box.y).toBe(0);
    expect(box.x + box.width).toBeCloseTo(1);
    expect(box.y + box.height).toBeCloseTo(1);
  });

  it('are listed once, and specks are left out', () => {
    const again = { ...JUMPER, name: 'Jumper', left: 110 };
    const speck = { name: 'Button', left: 500, top: 500, right: 510, bottom: 510 };

    const names = readPieces({ pieces: [JUMPER, again, speck, JEANS] }).map(({ name }) => name);

    expect(names).toEqual(['Navy jumper', 'Jeans']);
  });
});

describe('asking for the clothes in a photo', () => {
  let dresser: Shopping;

  beforeEach(async () => {
    dresser = await startShopping();
  });

  const ask = async (data?: Buffer) =>
    dresser.upload(
      '/api/capture/pieces',
      [{ name: 'a.jpg', type: 'image/jpeg', data: data ?? (await aPhoto('#1f2a44')) }],
      {},
    );

  it('is refused without a key', async () => {
    expect((await ask()).status).toBe(409);
  });

  it('answers with names and boxes, and keeps nothing', async () => {
    dresser.useAI();

    const answer = await ask();

    expect(answer.status).toBe(200);
    expect(answer.body.data).toHaveLength(2);
    expect(answer.body.data[0].name).toBe('Navy jumper');
    expect(dresser.ai.calls.at(-1)!.images).toBe(1);
    expect(dresser.server.media.getRows()).toEqual([]);
  });

  it('says so when there are none, or when the file is no picture', async () => {
    dresser.useAI();
    dresser.ai.answers.pieces = { pieces: [] };

    expect((await ask()).status).toBe(422);
    expect((await ask(Buffer.from('no picture'))).status).toBe(415);
  });
});
