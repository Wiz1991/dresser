// Measuring pictures of clothes and people, on drawn ones.
import sharp, { type Sharp } from 'sharp';
import { describe, expect, it } from 'vitest';
import { type Lab, rgbToLab } from '../../../domain/clothes/lab.ts';
import type { GarmentType } from '../../../domain/types.ts';
import { getColourDifference } from '../../../server/features/capture/colour-space.ts';
import type { Check } from '../../../server/features/pictures/check.ts';
import { matchClothColour } from '../../../server/features/pictures/cloth-colour.ts';
import { cutFromPlainBackground } from '../../../server/features/pictures/plain-ground.ts';
import { photoProblems } from '../../../server/features/pictures/try-on/body-photo.ts';
import { drift } from '../../../server/features/pictures/try-on/check-result.ts';
import { framePhoto } from '../../../server/features/pictures/try-on/person-photo.ts';
import { hemAt } from '../../../server/features/pictures/try-on/try-on.prompt.ts';
import { figure, shirt } from '../../fakes/drawn.ts';
import { anItem } from '../../fixtures/wardrobe.ts';

const getFailed = (checks: Check[]) => checks.filter(check => !check.ok).map(check => check.name);

describe('the distance of two colours', () => {
  it.each<[Lab, Lab, number]>([
    [[50, 2.6772, -79.7751], [50, 0, -82.7485], 2.0425],
    [[50, 2.5, 0], [73, 25, -18], 27.1492],
    [[2.0776, 0.0795, -1.135], [0.9033, -0.0636, -0.5514], 0.9082],
  ])('matches the published CIEDE2000 example %j and %j', (one, other, distance) => {
    expect(getColourDifference(one, other)).toBeCloseTo(distance, 3);
  });
});

describe('correcting the colour of a made picture', () => {
  /** The average in the middle of the shirt. */
  const clothColour = async (picture: Buffer): Promise<Lab> => {
    const chest = { left: 400, top: 500, width: 200, height: 200 };
    const { channels } = await sharp(await sharp(picture).extract(chest).toBuffer()).stats();
    const [red, green, blue] = channels.map(({ mean }) => Math.round(mean));
    return rgbToLab(red, green, blue);
  };

  it('brings a mild cast back to the real colour', async () => {
    const real = await shirt({ noise: 5 });
    const warm = await shirt({ fill: '#47587a' });

    const corrected = await matchClothColour(real, warm);

    expect(corrected).not.toBeNull();
    const cloth = await clothColour(real);
    const before = getColourDifference(cloth, await clothColour(warm));
    const after = getColourDifference(cloth, await clothColour(corrected!.image));
    expect(before).toBeGreaterThan(4);
    expect(after).toBeLessThan(1.5);
  });

  it('leaves a different colour alone', async () => {
    const real = await shirt({ noise: 5 });
    const red = await shirt({ fill: '#8a2030' });

    expect(await matchClothColour(real, red)).toBeNull();
  });
});

describe('the simple cut-out', () => {
  it('finds a garment on plain ground', async () => {
    const picture = await shirt({ ground: '#f0f0ee', shade: 0.05 });

    const cut = await sharp(await cutFromPlainBackground(picture))
      .raw()
      .toBuffer({ resolveWithObject: true });

    const opacityAt = (x: number, y: number) => cut.data[(y * cut.info.width + x) * 4 + 3];
    expect([cut.info.width, cut.info.height]).toEqual([1000, 1200]);
    expect(opacityAt(0, 0)).toBe(0);
    expect(opacityAt(500, 600)).toBe(255);
  });
});

describe('a photo of the person', () => {
  const jpeg = (picture: Sharp) => picture.jpeg().toBuffer();

  it('has no problems when it is good', async () => {
    expect(await photoProblems(await figure(), 'front')).toEqual([]);
  });

  it.each<[string, (good: Buffer) => Sharp, RegExp]>([
    ['too dark', good => sharp(good).modulate({ brightness: 0.15 }), /dark/],
    ['not sharp', good => sharp(good).blur(14), /sharp/],
    ['too small', good => sharp(good).resize(300), /small/],
    ['not upright', good => sharp(good).resize(1600, 900, { fit: 'cover' }), /upright/],
    [
      'taken from far away',
      good =>
        sharp(good)
          .resize(450, 800)
          .extend({ top: 700, left: 200, right: 200, background: '#d9d6cf' }),
      /far away/,
    ],
  ])('is refused when it is %s', async (_, spoil, problem) => {
    const spoilt = await jpeg(spoil(await figure()));

    expect((await photoProblems(spoilt, 'front')).join()).toMatch(problem);
  });

  it('is trimmed at the sides only', async () => {
    const framed = await framePhoto(await figure());

    const { width, height } = await sharp(framed.image).metadata();
    expect(framed.ratio).toBeCloseTo(9 / 16);
    expect(height).toBe(1600);
    expect(width / height).toBeCloseTo(9 / 16, 2);
  });
});

describe('a try-on compared with the photo of the person', () => {
  type Person = Parameters<typeof figure>[0];
  const failedWhen = async (person: Person) =>
    getFailed(await drift(await figure(), await figure(person)));

  it('passes when only the clothes changed', async () => {
    expect(await failedWhen({ top: '#7a2230', legs: '#c9b48a' })).toEqual([]);
  });

  it('names another face', async () => {
    expect(await failedWhen({ top: '#7a2230', face: 'b' })).toContain('Face');
  });

  it('names only the face when the skin is another', async () => {
    expect(await failedWhen({ top: '#7a2230', skin: '#e3bfa4' })).toEqual(['Face']);
  });

  it('names another room', async () => {
    expect(await failedWhen({ top: '#7a2230', wall: '#7f9db5' })).toContain('Background');
  });

  it('names another height', async () => {
    const person = await figure();
    const squashed = await sharp(person).resize(900, 1400, { fit: 'fill' }).toBuffer();
    const shorter = await sharp(squashed)
      .extend({ top: 200, background: '#d9d6cf' })
      .jpeg()
      .toBuffer();

    expect(getFailed(await drift(person, shorter))).toContain('Body');
  });
});

describe('where a hem ends', () => {
  const ofLength = (type: GarmentType, length: number) => anItem({ type, fit: { length } });

  it.each<[GarmentType, number, RegExp]>([
    ['coat', 105, /knee|thigh/],
    ['tee', 70, /hips|thigh/],
    ['tee', 48, /hips|waist/],
  ])('is put into words: a %s of %i cm', (type, length, words) => {
    expect(hemAt(ofLength(type, length), { height: 180 })).toMatch(words);
  });

  it('is not said without the height of the person', () => {
    expect(hemAt(ofLength('tee', 70), {})).toBeNull();
  });
});
