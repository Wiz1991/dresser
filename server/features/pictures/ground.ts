// A plain ground to show a garment on, chosen so that the garment stands out.
import sharp from 'sharp';
import { hexToLab } from '../../../domain/clothes/lab.ts';

const PALE_GROUND = '#f3f3f1';
const DARKER_GROUND = '#d4d4d1';

export const getBackgroundColour = (hex: string) => {
  const [lightness] = hexToLab(hex);
  return lightness > 84 ? DARKER_GROUND : PALE_GROUND;
};

/** A garment on plain ground that differs from it, as JPEG. */
export async function addBackground(
  picture: Buffer,
  hex = '#808080',
  longest = 1400,
): Promise<Buffer> {
  return sharp(picture)
    .resize({ width: longest, height: longest, fit: 'inside', withoutEnlargement: true })
    .flatten({ background: getBackgroundColour(hex) })
    .jpeg({ quality: 93 })
    .toBuffer();
}
