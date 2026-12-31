import type { OpenImage } from '@komoda/images/open-image.ts';

export async function readRgba(picture: OpenImage) {
  const { data, info } = await picture.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}
