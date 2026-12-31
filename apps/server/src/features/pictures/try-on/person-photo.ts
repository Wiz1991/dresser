import { openImage } from '@komoda/images/open-image.ts';
import { getNearestSize } from '../../../ai/picture-models.ts';

const RATIOS: [name: string, value: number][] = [
  ['9:16', 9 / 16],
  ['2:3', 2 / 3],
  ['3:4', 3 / 4],
  ['4:5', 4 / 5],
  ['1:1', 1],
];

export async function framePhoto(photo: Buffer): Promise<{ image: Buffer; ratio: number }> {
  const meta = await openImage(photo).metadata();
  const width = meta.width!;
  const height = meta.height!;
  const ratio = getShapeFor(width / height);
  const trimmed = Math.min(width, Math.round(height * ratio));
  let framed = await openImage(photo)
    .extract({ left: Math.floor((width - trimmed) / 2), top: 0, width: trimmed, height })
    .toBuffer();
  const missing = Math.max(0, Math.round(height * ratio) - trimmed);

  if (missing > 2) {
    const left = missing >> 1;

    framed = await openImage(framed)
      .extend({ left, right: missing - left, extendWith: 'mirror' })
      .toBuffer();
  }

  const image = await openImage(framed)
    .resize({ height: 2048, withoutEnlargement: true })
    .jpeg({ quality: 92 })
    .toBuffer();

  return { image, ratio };
}

function getShapeFor(own: number): number {
  const trims = RATIOS.findLast(([, value]) => value <= own * 1.01 && value > own * 0.86);
  const closest = RATIOS.find(([name]) => name === getNearestSize(own));
  return (trims ?? closest)?.[1] ?? 3 / 4;
}
