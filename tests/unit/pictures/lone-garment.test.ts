import sharp, { type OverlayOptions } from 'sharp';
import { describe, expect, it } from 'vitest';
import { makeLoneGarment } from '../../../server/features/pictures/lone-garment.ts';

const cloth = (left: number, top: number, width: number, height: number): OverlayOptions => ({
  input: { create: { width, height, channels: 3, background: '#26304f' } },
  left,
  top,
});

const shoot = (pieces: OverlayOptions[], background = '#ffffff') =>
  sharp({ create: { width: 800, height: 1000, channels: 3, background } })
    .composite(pieces)
    .jpeg({ quality: 95 })
    .toBuffer();

async function measure(picture: Buffer) {
  const { data, info } = await sharp(picture)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const getAlpha = (x: number, y: number) => data[(y * info.width + x) * 4 + 3];

  return {
    shape: info.width / info.height,
    corner: getAlpha(0, 0),
    middle: getAlpha(info.width >> 1, info.height >> 1),
    betweenLegs: getAlpha(info.width >> 1, Math.round(info.height * 0.8)),
  };
}

describe('a garment for the picture of an outfit', () => {
  it('comes off an even ground and fills its picture', async () => {
    const photo = await shoot([cloth(200, 100, 400, 800)]);
    const { shape, middle } = await measure(await makeLoneGarment(photo, 480));

    expect(shape).toBeCloseTo(0.5, 1);
    expect(middle).toBe(255);
  });

  it('lets the ground through between two legs', async () => {
    const photo = await shoot([
      cloth(250, 100, 300, 300),
      cloth(250, 400, 120, 500),
      cloth(430, 400, 120, 500),
    ]);

    const { betweenLegs } = await measure(await makeLoneGarment(photo, 480));

    expect(betweenLegs).toBe(0);
  });

  it('stays a photo with round corners when it runs out of the picture', async () => {
    const photo = await shoot([cloth(200, 300, 400, 700)]);
    const { shape, corner, middle } = await measure(await makeLoneGarment(photo, 480));

    expect(shape).toBeCloseTo(0.8, 1);
    expect(corner).toBe(0);
    expect(middle).toBe(255);
  });

  it('stays a photo when hardly anything of it differs from the ground', async () => {
    const photo = await shoot([cloth(200, 100, 20, 800), cloth(580, 100, 20, 800)]);
    const { shape } = await measure(await makeLoneGarment(photo, 480));

    expect(shape).toBeCloseTo(0.8, 1);
  });

  it('loses the empty edge when it has no ground of its own', async () => {
    const cutOut = await sharp({
      create: { width: 1000, height: 1200, channels: 4, background: '#0000' },
    })
      .composite([cloth(300, 200, 400, 800)])
      .png()
      .toBuffer();

    const { shape, corner } = await measure(await makeLoneGarment(cutOut, 480));

    expect(shape).toBeCloseTo(0.5, 2);
    expect(corner).toBe(255);
  });
});
