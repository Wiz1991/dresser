import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import {
  getPhotoFaults,
  getPhotoProblems,
} from '../../../server/features/pictures/try-on/body-photo.ts';
import { framePhoto } from '../../../server/features/pictures/try-on/person-photo.ts';
import { posed } from '../../fakes/drawn.ts';

const BODY_POSES = ['front', 'threequarter', 'side', 'back'] as const;

const emptyRoom = () => posed(null);

const darkPhoto = async () =>
  sharp(await posed('front'))
    .modulate({ brightness: 0.15 })
    .jpeg()
    .toBuffer();

describe.each(BODY_POSES)('somebody who stands well in the picture: %s', pose => {
  it.each([
    { shape: '2:3', size: { w: 1080, h: 1620 } },
    { shape: '3:4, as phones take it', size: { w: 1512, h: 2016 } },
    { shape: '9:16', size: { w: 1080, h: 1920 } },
  ])('passes the check in $shape', async ({ size }) => {
    expect(await getPhotoFaults(await posed(pose, size), pose)).toEqual([]);
  });

  it('is not trimmed by the try-on', async () => {
    const framed = await framePhoto(await posed(pose));

    const { width, height } = await sharp(framed.image).metadata();
    expect(framed.ratio).toBeCloseTo(2 / 3);
    expect(width! / height!).toBeCloseTo(2 / 3, 2);
  });
});

describe('a room too lively to tell', () => {
  async function photoBehindStripes() {
    const stripes = Array.from(
      { length: 27 },
      (_, index) => `<rect x="${index * 40}" width="20" height="1620" fill="#203040"/>`,
    );

    const overlay = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1620">${stripes.join('')}</svg>`;

    return sharp(await posed('front'))
      .composite([{ input: Buffer.from(overlay) }])
      .jpeg()
      .toBuffer();
  }

  it('is no fault', async () => {
    expect(await getPhotoFaults(await photoBehindStripes(), 'front')).toEqual([]);
  });
});

describe('the finished photo', () => {
  it.each([
    { situation: 'the head is cut off', figure: { y: -40 }, fault: 'head' },
    { situation: 'the feet are cut off', figure: { y: 40 }, fault: 'feet' },
    { situation: 'the person is far away', figure: { size: 0.6 }, fault: 'far' },
  ])('has a fault when $situation', async ({ figure, fault }) => {
    const photo = await posed('front', figure);

    expect(await getPhotoFaults(photo, 'front')).toEqual([fault]);
  });

  it('has a fault when nobody is in it', async () => {
    expect(await getPhotoFaults(await emptyRoom(), 'front')).toEqual(['nobody']);
  });

  it('has a fault when it is dark, and says to stand by a window', async () => {
    const photo = await darkPhoto();

    expect(await getPhotoFaults(photo, 'front')).toContain('dark');
    expect((await getPhotoProblems(photo, 'front')).join()).toMatch(/window/);
  });
});
