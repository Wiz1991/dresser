import { AppError } from '@komoda/domain/app-error.ts';
import { openImage } from '@komoda/images/open-image.ts';

const FORMATS = ['jpeg', 'png', 'webp', 'avif', 'heif', 'gif', 'tiff'];
const LIMITS = { limitInputPixels: 80e6 };
const createBadImageError = (message: string) => new AppError(415, 'bad_image', message);

const asBadImage = (error: unknown, message: string) =>
  error instanceof AppError ? error : createBadImageError(message);

export interface PreparedPicture {
  data: Buffer;
  mime: 'image/webp' | 'image/jpeg';
  width: number;
  height: number;
}

export async function preparePicture(input: Buffer, max: number): Promise<PreparedPicture> {
  const isTransparent = await checkPicture(input);
  const upright = openImage(input, LIMITS)
    .rotate()
    .resize({ width: max, height: max, fit: 'inside', withoutEnlargement: true });
  const encoded = isTransparent
    ? upright.webp({ quality: 92, alphaQuality: 100 })
    : upright.jpeg({ quality: 92, chromaSubsampling: '4:4:4' });

  try {
    const { data, info } = await encoded.toBuffer({ resolveWithObject: true });

    return {
      data,
      mime: isTransparent ? 'image/webp' : 'image/jpeg',
      width: info.width,
      height: info.height,
    };
  } catch (error) {
    throw asBadImage(error, 'This picture is damaged, or its format isn’t supported. Try a JPEG.');
  }
}

async function checkPicture(input: Buffer) {
  const { format, hasAlpha } = await readMetadata(input);

  if (!FORMATS.includes(format ?? '')) {
    throw createBadImageError(
      'This kind of picture isn’t supported. Use a JPEG, PNG or WebP picture.',
    );
  }

  return !!hasAlpha && !(await openImage(input).stats()).isOpaque;
}

async function readMetadata(input: Buffer) {
  try {
    return await openImage(input, LIMITS).metadata();
  } catch (error) {
    throw asBadImage(error, 'Komoda can’t open this file. Use a JPEG, PNG or WebP picture.');
  }
}
