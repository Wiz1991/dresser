import { openImage } from '@komoda/images/open-image.ts';

const LONGEST = 1024;

export const prepareReferencePhoto = (photo: Buffer): Promise<Buffer> =>
  openImage(photo)
    .resize({ width: LONGEST, height: LONGEST, fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#fff' })
    .jpeg({ quality: 92 })
    .toBuffer();
