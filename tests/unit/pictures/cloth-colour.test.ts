import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { rgbToLab } from '../../../domain/clothes/lab.ts';
import { getClothColourDifference } from '../../../server/features/capture/colour-space.ts';
import { matchClothColour } from '../../../server/features/pictures/cloth-colour.ts';
import { shirt } from '../../fakes/drawn.ts';

/** The colour in the middle of the chest, or lower down. */
async function colourAt(picture: Buffer, y = 700) {
  const { data, info } = await sharp(picture).raw().toBuffer({ resolveWithObject: true });
  const pixel = (y * info.width + 500) * info.channels;
  return rgbToLab(data[pixel], data[pixel + 1], data[pixel + 2]);
}

describe('bringing a made picture back to the colour in the photo', () => {
  it('puts a navy shirt right that was drawn too light', async () => {
    const real = await shirt({ fill: '#2f4a78' });
    const made = await shirt({ fill: '#4a679a' });

    const matched = await matchClothColour(real, made);

    const before = getClothColourDifference(await colourAt(made), await colourAt(real));
    const after = getClothColourDifference(await colourAt(matched!.image), await colourAt(real));
    expect(before).toBeGreaterThan(3);
    expect(after).toBeLessThan(1.5);
  });

  it('leaves a picture alone that has the right colour already', async () => {
    const real = await shirt({ fill: '#2f4a78' });

    expect(await matchClothColour(real, real)).toBeNull();
  });

  it('refuses a red shirt for a navy one', async () => {
    const real = await shirt({ fill: '#2f4a78' });
    const made = await shirt({ fill: '#8a2030' });

    expect(await matchClothColour(real, made)).toBeNull();
  });

  it('does not grey a white shirt that was photographed in dim light', async () => {
    const real = await shirt({ fill: '#c4c2bd' });
    const made = await shirt({ fill: '#efeeeb' });

    const matched = await matchClothColour(real, made);

    const [lightness] = await colourAt(matched?.image ?? made);
    expect(lightness).toBeGreaterThan(90);
  });

  it('does not brown a black shirt that was photographed under a lamp', async () => {
    const real = await shirt({ fill: '#1f1b19' });
    const made = await shirt({ fill: '#111112' });

    const matched = await matchClothColour(real, made);

    expect(
      getClothColourDifference(await colourAt(matched?.image ?? made), await colourAt(made)),
    ).toBeLessThan(1);
  });
});
