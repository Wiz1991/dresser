import { cutCloseups } from '@komoda/server/features/pictures/details.ts';
import sharp from 'sharp';
import { expect, it } from 'vitest';

const createPhoto = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: '#4a6a8a' } })
    .jpeg()
    .toBuffer();

it('looks at a large photo from close by, piece by piece', async () => {
  const closeups = await cutCloseups(await createPhoto(1800, 2400));
  const sizes = await Promise.all(closeups.map(closeup => sharp(closeup).metadata()));

  expect(sizes).toHaveLength(6);
  expect(sizes[0]).toMatchObject({ width: 1080, height: 960 });
});

it('leaves a photo that can be seen whole as it is', async () => {
  expect(await cutCloseups(await createPhoto(1000, 1200))).toEqual([]);
});
