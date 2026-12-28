import sharp from 'sharp';
import { cutFromPlainBackground } from './plain-ground.ts';

export async function createTile(picture: Buffer): Promise<Buffer> {
  try {
    const { createCutout } = await import('../capture/cutout.ts');
    const { image, confident } = await createCutout(picture);

    if (confident) {
      return await sharp(image)
        .resize(1000, 1200, { fit: 'contain', background: '#0000' })
        .png()
        .toBuffer();
    }
  } catch {}

  return cutFromPlainBackground(picture);
}
