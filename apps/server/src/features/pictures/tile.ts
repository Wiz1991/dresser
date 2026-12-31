import { openImage } from '@komoda/images/open-image.ts';
import { cutFromPlainBackground, cutOut } from '../../image-processor.ts';

export async function createTile(picture: Buffer): Promise<Buffer> {
  try {
    const { image, confident } = await cutOut(picture);

    if (confident) {
      return await openImage(image)
        .resize(1000, 1200, { fit: 'contain', background: '#0000' })
        .png()
        .toBuffer();
    }
  } catch {}

  return cutFromPlainBackground(picture);
}
