import { createRequire } from 'node:module';

const sharp = createRequire(import.meta.url)('sharp');
const WAYS: Record<string, string> = { squeeze: 'fill', 'scale-down': 'inside' };

export async function workOnPicture(
  picture: Buffer,
  steps: any[],
  { format, quality, background }: any,
): Promise<Buffer> {
  let made = sharp(picture).rotate();

  for (const { width, height, fit } of steps) {
    made = made.resize({ width, height, fit: WAYS[fit] });
  }

  if (background) {
    made = made.flatten({ background });
  }
  if (!format.startsWith('rgb')) {
    return made[format.slice(6)]({ quality }).toBuffer();
  }

  const colours = made.toColourspace('srgb');
  return (format === 'rgba' ? colours.ensureAlpha() : colours.removeAlpha()).raw().toBuffer();
}
