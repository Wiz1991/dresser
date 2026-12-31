import { toLab } from '@komoda/garment-images/colour-space.ts';
import { floodBackground } from '@komoda/garment-images/cutout/flood.ts';
import type { AskImages } from '@komoda/images/cloudflare-images.ts';
import sharp, { type Sharp } from 'sharp';

const WAYS: Record<string, 'fill' | 'inside'> = { squeeze: 'fill', 'scale-down': 'inside' };

export const workOnPicture: AskImages = async (picture, steps, { format, quality, background }) => {
  let made = sharp(picture).rotate();

  for (const { width, height, fit, segment } of steps) {
    made = segment
      ? await removeBackground(made)
      : made.resize({ width, height, fit: WAYS[fit ?? ''] });
  }

  if (background) {
    made = made.flatten({ background });
  }
  if (!format.startsWith('rgb')) {
    return made.toFormat(format.slice(6) as 'jpeg', { quality }).toBuffer();
  }

  const colours = made.toColourspace('srgb');
  return (format === 'rgba' ? colours.ensureAlpha() : colours.removeAlpha()).raw().toBuffer();
};

async function removeBackground(picture: Sharp) {
  const { data, info } = await picture
    .removeAlpha()
    .toColourspace('srgb')
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { width, height } = info;
  const { garment } = floodBackground(toLab(data, width * height), width, height);
  const alpha = Buffer.from(Array.from(garment, share => Math.round(share * 255)));

  return sharp(data, { raw: { width, height, channels: 3 } }).joinChannel(alpha, {
    raw: { width, height, channels: 1 },
  });
}
